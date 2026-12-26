// System audio as frequency bands for the music bars. WASAPI loopback hears whatever the default
// speakers play (Spotify included, no login), a 1024-point FFT splits it, and 12 log-spaced bands
// from 40 Hz to 16 kHz come out as 0..1. No crate beyond `windows`.
use std::{f32::consts::PI, thread, time::{Duration, Instant}};
use windows::Win32::{
    Foundation::E_FAIL,
    Media::Audio::{
        eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDevice, IMMDeviceEnumerator, MMDeviceEnumerator,
        AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK,
    },
    System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED},
};

pub const BANDS: usize = 12;
const N: usize = 1024;
const LOW_HZ: f32 = 40.0;
const HIGH_HZ: f32 = 16_000.0;
const FLOOR_DB: f32 = -66.0; // quieter than this is an empty bar
const TILT_DB: f32 = 2.4; // added per band, so the treble isn't drowned out by the bass
const BUFFER_100NS: i64 = 1_000_000; // 100 ms of shared-mode buffer
const EVERY: Duration = Duration::from_millis(16);
const DEVICE_CHECK: Duration = Duration::from_secs(2); // how often to look for a new default output

/// Captures until the device goes away or another becomes the default (headphones plugged in), calling `send`
/// about 60 times a second while something is playing. Silence sends nothing.
pub fn run(mut send: impl FnMut([f32; BANDS])) -> windows::core::Result<()> {
    // SAFETY: COM setup and WASAPI calls on this thread only. The mix format is freed once used,
    // and each GetBuffer pointer is read for exactly the frames it reports before ReleaseBuffer.
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED); // "already initialized" is fine
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let device = devices.GetDefaultAudioEndpoint(eRender, eConsole)?;
        let id = device_id(&device)?;
        let client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
        let format = client.GetMixFormat()?;
        let (channels, rate, bits) =
            ((*format).nChannels as usize, (*format).nSamplesPerSec as f32, (*format).wBitsPerSample);
        let init = client.Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, BUFFER_100NS, 0, format, None);
        CoTaskMemFree(Some(format as *const _));
        init?;
        // shortcut: the shared-mode mix format is 32-bit float on Windows 10 and 11; other formats are not read.
        if bits != 32 || channels == 0 {
            return Err(E_FAIL.into());
        }
        let capture: IAudioCaptureClient = client.GetService()?;
        client.Start()?;
        let mut ring = vec![0f32; N];
        let mut checked = Instant::now();
        loop {
            thread::sleep(EVERY);
            if checked.elapsed() >= DEVICE_CHECK {
                checked = Instant::now();
                if device_id(&devices.GetDefaultAudioEndpoint(eRender, eConsole)?)? != id {
                    return Ok(()); // the caller starts again on the new default
                }
            }
            let mut fresh = false;
            while capture.GetNextPacketSize()? > 0 {
                let (mut data, mut frames, mut flags) = (std::ptr::null_mut(), 0u32, 0u32);
                capture.GetBuffer(&mut data, &mut frames, &mut flags, None, None)?;
                let silent = flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0 || data.is_null();
                let samples: &[f32] =
                    if silent { &[] } else { std::slice::from_raw_parts(data as *const f32, frames as usize * channels) };
                push_mono(&mut ring, samples, channels, frames as usize);
                capture.ReleaseBuffer(frames)?;
                fresh = true;
            }
            if fresh {
                send(bands(&ring, rate));
            }
        }
    }
}


/// The endpoint's id string, which stays the same for one device across restarts.
unsafe fn device_id(device: &IMMDevice) -> windows::core::Result<String> {
    let raw = device.GetId()?;
    let id = raw.to_string().unwrap_or_default();
    CoTaskMemFree(Some(raw.0 as *const _));
    Ok(id)
}

/// Appends `frames` frames to the end of `ring` as mono, dropping the oldest. Empty samples mean silence.
fn push_mono(ring: &mut [f32], samples: &[f32], channels: usize, frames: usize) {
    let n = ring.len();
    let keep = frames.min(n);
    ring.copy_within(keep.., 0);
    for (i, slot) in ring[n - keep..].iter_mut().enumerate() {
        let frame = frames - keep + i;
        *slot = if samples.is_empty() {
            0.0
        } else {
            samples[frame * channels..(frame + 1) * channels].iter().sum::<f32>() / channels as f32
        };
    }
}

/// Loudest level in each of the 12 bands, 0 (at or under FLOOR_DB) to 1 (full scale).
pub fn bands(samples: &[f32], rate: f32) -> [f32; BANDS] {
    let mut re: Vec<f32> =
        samples.iter().enumerate().map(|(i, s)| s * (0.5 - 0.5 * (2.0 * PI * i as f32 / (N - 1) as f32).cos())).collect();
    let mut im = vec![0f32; N];
    fft(&mut re, &mut im);
    let bin_hz = rate / N as f32;
    let edge = |b: usize| LOW_HZ * (HIGH_HZ / LOW_HZ).powf(b as f32 / BANDS as f32);
    let mut out = [0f32; BANDS];
    for (b, slot) in out.iter_mut().enumerate() {
        let first = ((edge(b) / bin_hz) as usize).max(1); // bin 0 is DC, not sound
        let last = ((edge(b + 1) / bin_hz) as usize).clamp(first + 1, N / 2);
        let peak = (first..last).map(|i| re[i].hypot(im[i])).fold(0.0, f32::max);
        // A full-scale sine through a Hann window peaks at N/4.
        let db = 20.0 * (peak / (N as f32 / 4.0) + 1e-9).log10() + TILT_DB * b as f32;
        *slot = ((db - FLOOR_DB) / -FLOOR_DB).clamp(0.0, 1.0);
    }
    out
}

/// In-place radix-2 FFT; the length must be a power of two.
fn fft(re: &mut [f32], im: &mut [f32]) {
    let n = re.len();
    let mut j = 0;
    for i in 1..n {
        let mut bit = n >> 1;
        while j & bit != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j |= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }
    let mut len = 2;
    while len <= n {
        let ang = -2.0 * PI / len as f32;
        let (wr, wi) = (ang.cos(), ang.sin());
        for start in (0..n).step_by(len) {
            let (mut cr, mut ci) = (1.0f32, 0.0f32);
            for k in 0..len / 2 {
                let (a, b) = (start + k, start + k + len / 2);
                let tr = re[b] * cr - im[b] * ci;
                let ti = re[b] * ci + im[b] * cr;
                re[b] = re[a] - tr;
                im[b] = im[a] - ti;
                re[a] += tr;
                im[a] += ti;
                let next = cr * wr - ci * wi;
                ci = cr * wi + ci * wr;
                cr = next;
            }
        }
        len <<= 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sine(hz: f32, amp: f32) -> Vec<f32> {
        (0..N).map(|i| amp * (2.0 * PI * hz * i as f32 / 48_000.0).sin()).collect()
    }

    #[test]
    fn silence_is_empty_bars() {
        assert_eq!(bands(&vec![0.0; N], 48_000.0), [0.0; BANDS]);
    }

    #[test]
    fn a_tone_lights_its_own_band() {
        // 1 kHz sits in band 6 of 12 between 40 Hz and 16 kHz.
        let b = bands(&sine(1_000.0, 0.5), 48_000.0);
        let loudest = (0..BANDS).max_by(|&x, &y| b[x].total_cmp(&b[y])).unwrap();
        assert_eq!(loudest, 6, "bands: {b:?}");
        assert!(b[0] < 0.4 && b[11] < b[6], "bands: {b:?}");
    }

    #[test]
    fn mono_mix_keeps_the_newest_frames() {
        let mut ring = vec![9.0; 4];
        push_mono(&mut ring, &[1.0, 3.0, 5.0, 7.0], 2, 2); // two stereo frames: (1,3) and (5,7)
        assert_eq!(ring, vec![9.0, 9.0, 2.0, 6.0]);
        push_mono(&mut ring, &[], 2, 1); // a silent frame
        assert_eq!(ring, vec![9.0, 2.0, 6.0, 0.0]);
    }
}
