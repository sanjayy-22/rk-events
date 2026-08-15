#!/usr/bin/env python3
import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

# Timing template: (start_time, end_time, effect)
TEMPLATE_TIMINGS = [
    (0.0, 2.2, "normal"),
    (2.2, 9.8, "slow"),
    (9.8, 11.2, "fast"),
    (11.2, 14.0, "normal"),
    (14.0, 18.2, "slow"),
    (18.2, 19.3, "fast"),
    (19.3, 22.0, "normal"),
    (22.0, 24.9, "slow")
]

def check_ffmpeg():
    """Verify that ffmpeg and ffprobe are available in the system path."""
    ffmpeg_path = shutil.which("ffmpeg")
    ffprobe_path = shutil.which("ffprobe")
    if not ffmpeg_path or not ffprobe_path:
        print("ERROR: FFmpeg or FFprobe not found. Please install FFmpeg and add it to your PATH.", file=sys.stderr)
        sys.exit(1)
    return ffmpeg_path, ffprobe_path

def fix_webm_duration(input_path, ffmpeg_path):
    """
    Chrome's MediaRecorder writes WebM files without a duration metadata header (Duration: N/A).
    This function uses FFmpeg to remux the file into a clean MP4 container with valid duration metadata.
    Returns (working_path, is_temp) where is_temp indicates if working_path is a temp file to clean up.
    """
    # Only remux .webm files
    if not input_path.lower().endswith('.webm'):
        return input_path, False

    fixed_path = input_path + "_remuxed.mp4"
    cmd = [
        ffmpeg_path,
        "-y",
        "-i", input_path,
        "-c:v", "libx264",
        "-c:a", "aac",
        "-preset", "ultrafast",
        fixed_path
    ]

    print(f"Pre-processing Chrome WebM (fixing duration): {input_path} -> {fixed_path}")
    try:
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        if res.returncode == 0 and os.path.exists(fixed_path):
            print("WebM remux successful!")
            return fixed_path, True
        else:
            print(f"WebM remux failed (stderr): {res.stderr[:500]}", file=sys.stderr)
    except Exception as e:
        print(f"WebM remux error: {e}", file=sys.stderr)

    return input_path, False

def get_video_info(video_path, ffprobe_path):
    """Retrieve video metadata including dimensions, duration, and audio presence."""
    # Check width, height, duration
    cmd = [
        ffprobe_path, "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=width,height,duration,r_frame_rate",
        "-of", "json", video_path
    ]
    try:
        result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=True)
        data = json.loads(result.stdout)
        stream = data.get("streams", [{}])[0]
        
        width = int(stream.get("width", 0))
        height = int(stream.get("height", 0))
        
        # Frame rate parsing
        r_frame_rate = stream.get("r_frame_rate", "30/1")
        if "/" in r_frame_rate:
            num, den = map(int, r_frame_rate.split("/"))
            fps = num / den if den != 0 else 30.0
        else:
            fps = float(r_frame_rate)
            
        duration = stream.get("duration")
        if duration:
            duration = float(duration)
        else:
            # Fallback duration from format
            cmd_fmt = [
                ffprobe_path, "-v", "error",
                "-show_entries", "format=duration",
                "-of", "json", video_path
            ]
            result_fmt = subprocess.run(cmd_fmt, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=True)
            data_fmt = json.loads(result_fmt.stdout)
            duration = float(data_fmt.get("format", {}).get("duration", 0.0))
            
    except Exception as e:
        print(f"ERROR reading video streams: {e}", file=sys.stderr)
        sys.exit(1)

    # Check for audio stream presence
    cmd_audio = [
        ffprobe_path, "-v", "error",
        "-select_streams", "a:0",
        "-show_entries", "stream=codec_type",
        "-of", "json", video_path
    ]
    has_audio = False
    try:
        result_audio = subprocess.run(cmd_audio, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=True)
        data_audio = json.loads(result_audio.stdout)
        if data_audio.get("streams"):
            has_audio = True
    except Exception:
        has_audio = False

    return {
        "width": width,
        "height": height,
        "duration": duration,
        "fps": fps,
        "has_audio": has_audio
    }

def calculate_segments(mode, video_duration, slow_factor, fast_factor):
    """
    Calculate start/end time segments on the input video timeline.
    
    If mode is 'output':
       The template times represent the timeline of the OUTPUT video. We map them
       back to input times based on speed factors.
    If mode is 'input':
       The template times map directly to the INPUT video timeline.
    """
    input_segments = []
    
    if mode == "output":
        current_input_time = 0.0
        for start_out, end_out, effect in TEMPLATE_TIMINGS:
            duration_out = end_out - start_out
            if "slow" in effect:
                speed = slow_factor
            elif "fast" in effect:
                speed = fast_factor
            else:
                speed = 1.0
                
            duration_in = duration_out * speed
            
            # Bound check for video duration
            seg_start = current_input_time
            seg_end = current_input_time + duration_in
            
            input_segments.append({
                "start": seg_start,
                "end": seg_end,
                "speed": speed,
                "effect": effect,
                "duration_out": duration_out,
                "is_reverse": "reverse" in effect
            })
            current_input_time += duration_in
            
    else:  # mode == "input"
        for start_in, end_in, effect in TEMPLATE_TIMINGS:
            if "slow" in effect:
                speed = slow_factor
            elif "fast" in effect:
                speed = fast_factor
            else:
                speed = 1.0
                
            duration_in = end_in - start_in
            duration_out = duration_in / speed if speed > 0 else duration_in
            
            input_segments.append({
                "start": start_in,
                "end": end_in,
                "speed": speed,
                "effect": effect,
                "duration_out": duration_out,
                "is_reverse": "reverse" in effect
            })

    # Validate and crop segments to fit input video duration
    valid_segments = []
    for i, seg in enumerate(input_segments):
        if seg["start"] >= video_duration:
            print(f"Warning: Segment {i} starts at {seg['start']}s which is past input video duration ({video_duration}s). Truncating timeline here.", file=sys.stderr)
            break
            
        if seg["end"] > video_duration:
            original_duration_in = seg["end"] - seg["start"]
            seg["end"] = video_duration
            actual_duration_in = seg["end"] - seg["start"]
            # Recalculate duration_out proportionally
            seg["duration_out"] = (actual_duration_in / original_duration_in) * seg["duration_out"]
            valid_segments.append(seg)
            print(f"Warning: Segment {i} was clipped at {video_duration}s (end of input video).", file=sys.stderr)
            break
            
        valid_segments.append(seg)
        
    return valid_segments

def apply_reverse_windows(segments, reverse_start, reverse_end):
    """
    Splits segments at reverse_start and reverse_end boundaries if specified,
    marking any subsegments falling inside [reverse_start, reverse_end] as is_reverse=True.
    """
    if reverse_start is None or reverse_end is None or reverse_start >= reverse_end:
        return segments

    split_segments = []
    for seg in segments:
        s_start = seg["start"]
        s_end = seg["end"]
        speed = seg["speed"]
        effect = seg["effect"]
        already_reverse = seg.get("is_reverse", False)

        # Find points to cut within (s_start, s_end)
        cuts = sorted(list(set([s_start, s_end] + [pt for pt in (reverse_start, reverse_end) if s_start < pt < s_end])))

        for i in range(len(cuts) - 1):
            sub_start = cuts[i]
            sub_end = cuts[i + 1]
            sub_duration_in = sub_end - sub_start
            sub_duration_out = sub_duration_in / speed if speed > 0 else sub_duration_in
            is_rev = already_reverse or (sub_start >= reverse_start - 1e-5 and sub_end <= reverse_end + 1e-5)
            
            split_segments.append({
                "start": sub_start,
                "end": sub_end,
                "speed": speed,
                "effect": effect,
                "duration_out": sub_duration_out,
                "is_reverse": is_rev
            })

    return split_segments

def get_atempo_filter(speed):
    """
    Generates the audio tempo filter, chaining multiple 'atempo' filters
    if the speed is outside FFmpeg's single-filter limit of [0.5, 100.0].
    """
    if 0.5 <= speed <= 100.0:
        return f"atempo={speed}"
    elif speed < 0.5:
        # Chain multiple 0.5 filters (e.g. 0.25 speed requires two atempo=0.5)
        filters = []
        rem = speed
        while rem < 0.5:
            filters.append("atempo=0.5")
            rem /= 0.5
        if rem > 0:
            # Final remaining speed factor
            filters.append(f"atempo={rem:.4f}")
        return ",".join(filters)
    return f"atempo={speed}"

def build_filter_complex(segments, has_audio, target_width=None, target_height=None, has_overlay=False, overlay_opacity=1.0):
    """
    Constructs the FFmpeg -filter_complex string to:
    1. Trim the video/audio into speed segments.
    2. Reverse video/audio frames for marked segments.
    3. Change video speed using setpts.
    4. Change audio speed using atempo.
    5. Concatenate speed segments.
    6. Scale and crop to exact target resolution (1080x1920 for 9:16 portrait).
    7. Burn frame overlay on top of video if provided.
    """
    filter_parts = []
    num_segs = len(segments)
    
    # 1. Trimming, Reversing, and Speed Adjustments for each segment
    for i, seg in enumerate(segments):
        start = seg["start"]
        end = seg["end"]
        speed = seg["speed"]
        is_reverse = seg.get("is_reverse", False)
        
        # Video: trim -> setpts -> (reverse) -> setpts
        pts_factor = 1.0 / speed
        if is_reverse:
            filter_parts.append(
                f"[0:v]trim=start={start:.3f}:end={end:.3f},setpts=PTS-STARTPTS,reverse,setpts={pts_factor:.6f}*(PTS-STARTPTS)[v{i}]"
            )
        else:
            filter_parts.append(
                f"[0:v]trim=start={start:.3f}:end={end:.3f},setpts={pts_factor:.6f}*(PTS-STARTPTS)[v{i}]"
            )
        
        # Audio: atrim -> asetpts -> (areverse) -> atempo
        if has_audio:
            atempo_str = get_atempo_filter(speed)
            if is_reverse:
                filter_parts.append(
                    f"[0:a]atrim=start={start:.3f}:end={end:.3f},asetpts=PTS-STARTPTS,areverse,{atempo_str}[a{i}]"
                )
            else:
                filter_parts.append(
                    f"[0:a]atrim=start={start:.3f}:end={end:.3f},asetpts=PTS-STARTPTS,{atempo_str}[a{i}]"
                )
            
    # 2. Concatenation
    if has_audio:
        concat_inputs = "".join(f"[v{i}][a{i}]" for i in range(num_segs))
        filter_parts.append(
            f"{concat_inputs}concat=n={num_segs}:v=1:a=1[v_concat][a_concat]"
        )
    else:
        concat_inputs = "".join(f"[v{i}]" for i in range(num_segs))
        filter_parts.append(
            f"{concat_inputs}concat=n={num_segs}:v=1:a=0[v_concat]"
        )
        
    # 3. Scale and crop to exact resolution (1080x1920 for 9:16 portrait)
    scaled_label = "[v_scaled]" if has_overlay else "[v_final]"
    if target_width and target_height:
        filter_parts.append(
            f"[v_concat]scale={target_width}:{target_height}:force_original_aspect_ratio=increase,crop={target_width}:{target_height},setsar=1{scaled_label}"
        )
    else:
        filter_parts.append(f"[v_concat]null{scaled_label}")

    # 4. Burn Frame Overlay
    if has_overlay:
        if overlay_opacity < 0.99:
            filter_parts.append(
                f"[1:v]scale={target_width}:{target_height},format=rgba,colorchannelmixer=aa={overlay_opacity:.2f}[ov]"
            )
        else:
            filter_parts.append(
                f"[1:v]scale={target_width}:{target_height},format=rgba[ov]"
            )
        filter_parts.append(f"[v_scaled][ov]overlay=0:0:format=auto,setsar=1[v_final]")
        
    return ";".join(filter_parts)

def parse_time_to_seconds(time_str):
    """Helper to convert FFmpeg time string (hh:mm:ss.xx) to total seconds."""
    match = re.match(r"(\d+):(\d+):(\d+)\.(\d+)", time_str)
    if match:
        h, m, s, hs = map(int, match.groups())
        return h * 3600 + m * 60 + s + hs / 100.0
    
    match_short = re.match(r"(\d+):(\d+)\.(\d+)", time_str)
    if match_short:
        m, s, hs = map(int, match_short.groups())
        return m * 60 + s + hs / 100.0
        
    try:
        return float(time_str)
    except ValueError:
        return 0.0

def merge_original_audio(output_path, audio_path, ffmpeg_path, audio_start=0.0, audio_end=None):
    """
    Mix the cropped audio file onto the processed video starting at audio_start seconds.
    If audio_end is given and > audio_start, clips exactly (audio_end - audio_start) seconds.
    The audio loops (`-stream_loop -1`) so short tracks cover the full video,
    and `-shortest` stops both tracks at the end of the recording.
    """
    tmp_path = output_path + "_merged.mp4"
    cmd = [
        ffmpeg_path, "-y",
        "-i", output_path,
    ]
    if audio_start > 0.01:
        cmd.extend(["-ss", f"{audio_start:.2f}"])
    if audio_end is not None and audio_end > audio_start:
        clip_duration = audio_end - audio_start
        cmd.extend(["-t", f"{clip_duration:.2f}"])
        
    cmd.extend([
        "-stream_loop", "-1",
        "-i", audio_path,
        "-map", "0:v:0",
        "-map", "1:a:0",
        "-c:v", "copy",
        "-c:a", "aac",
        "-b:a", "192k",
        "-shortest",
        "-movflags", "+faststart",
        tmp_path
    ])
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if res.returncode == 0 and os.path.exists(tmp_path):
        os.replace(tmp_path, output_path)
        end_info = f" to {audio_end:.2f}s" if audio_end is not None else ""
        print(f"MERGE_OK: original audio mixed onto final video (range: {audio_start:.2f}s{end_info})")
        return True
    keep_stderr = res.stderr[-800:] if res.stderr else ""
    print(f"MERGE FAILED: {keep_stderr}", file=sys.stderr)
    return False


def process_video(args):
    ffmpeg_path, ffprobe_path = check_ffmpeg()
    
    # Fix Chrome WebM missing duration header before processing
    working_input, is_temp = fix_webm_duration(args.input, ffmpeg_path)
    
    print(f"Scanning input video: {working_input}")
    info = get_video_info(working_input, ffprobe_path)
    print(f"Video Info: Size={info['width']}x{info['height']}, FPS={info['fps']:.2f}, Duration={info['duration']:.2f}s, Has Audio={info['has_audio']}")
    
    if info["duration"] <= 0:
        print("ERROR: Could not determine video duration. The input file may be corrupt.", file=sys.stderr)
        if is_temp and os.path.exists(working_input):
            os.remove(working_input)
        return False
    
    # Calculate timing segments
    segments = calculate_segments(args.mode, info["duration"], args.slow_factor, args.fast_factor)
    
    # Apply reverse window if enabled or reverse time arguments are passed
    if args.enable_reverse or (args.reverse_start is not None and args.reverse_end is not None):
        r_start = args.reverse_start if args.reverse_start is not None else 14.0
        r_end = args.reverse_end if args.reverse_end is not None else 18.2
        segments = apply_reverse_windows(segments, r_start, r_end)
        print(f"Applied reverse window: {r_start:.2f}s to {r_end:.2f}s")

    if not segments:
        print("ERROR: No valid segments could be calculated from the video.", file=sys.stderr)
        if is_temp and os.path.exists(working_input):
            os.remove(working_input)
        return False
    
    total_output_duration = sum(seg["duration_out"] for seg in segments)
    print(f"Total calculated output duration: {total_output_duration:.2f}s")

    # Determine target resolution (9:16 portrait -> 1080x1920, 16:9 landscape -> 1920x1080)
    target_w = args.target_width
    target_h = args.target_height
    if not target_w or not target_h:
        if args.aspect == "portrait" or (args.aspect is None and info["height"] > info["width"]):
            target_w = 1080
            target_h = 1920
        elif args.aspect == "landscape" or (args.aspect is None and info["width"] >= info["height"]):
            target_w = 1920
            target_h = 1080
        else:
            # Default to 1080x1920 portrait (9:16) for 'fit' or unknown aspect
            target_w = 1080
            target_h = 1920

    label = '9:16 Portrait' if target_h > target_w else '16:9 Landscape'
    print(f"Output Target Resolution: {target_w}x{target_h} ({label})")
    
    # Check if frame overlay is provided and exists
    has_overlay = bool(args.overlay and os.path.exists(args.overlay))
    overlay_opacity = getattr(args, 'overlay_opacity', 1.0)
    if overlay_opacity is None:
        overlay_opacity = 1.0
    if has_overlay:
        print(f"Applying Frame Overlay from: {args.overlay} (opacity={overlay_opacity})")

    # Generate the complex filter graph
    filter_complex = build_filter_complex(
        segments,
        info["has_audio"],
        target_width=target_w,
        target_height=target_h,
        has_overlay=has_overlay,
        overlay_opacity=overlay_opacity
    )
    
    # Assemble FFmpeg command
    cmd = [
        ffmpeg_path, "-y",
        "-i", working_input,
    ]
    if has_overlay:
        cmd.extend(["-i", args.overlay])
        
    cmd.extend([
        "-filter_complex", filter_complex,
        "-map", "[v_final]"
    ])
    if info["has_audio"]:
        cmd.extend(["-map", "[a_concat]"])
        
    cmd.extend([
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "21",
        "-pix_fmt", "yuv420p"
    ])
    
    if info["has_audio"]:
        cmd.extend([
            "-c:a", "aac",
            "-b:a", "128k"
        ])
        
    cmd.append(args.output)
    
    print("Processing started...")
    
    # Run FFmpeg and capture progress via stderr
    process = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        universal_newlines=True,
        bufsize=1
    )
    
    # Parse progress and capture stderr log
    time_regex = re.compile(r"time=(\d+:\d+:\d+\.\d+)")
    stderr_log = []
    
    while True:
        line = process.stderr.readline()
        if not line and process.poll() is not None:
            break
        if line:
            stderr_log.append(line)
            match = time_regex.search(line)
            if match:
                time_str = match.group(1)
                current_time = parse_time_to_seconds(time_str)
                if total_output_duration > 0:
                    progress = int(min(100, (current_time / total_output_duration) * 100))
                    print(f"PROGRESS:{progress}", flush=True)
                
    # Check execution status
    return_code = process.wait()
    
    # Clean up temp remuxed file
    if is_temp and os.path.exists(working_input):
        try:
            os.remove(working_input)
        except Exception:
            pass
    
    if return_code == 0:
        print("PROGRESS:100", flush=True)
        print(f"SUCCESS: Output saved to {args.output}")
        if args.audio and os.path.exists(args.audio):
            audio_start_val = getattr(args, 'audio_start', 0.0) or 0.0
            audio_end_val = getattr(args, 'audio_end', None)
            merged = merge_original_audio(args.output, args.audio, ffmpeg_path, audio_start=audio_start_val, audio_end=audio_end_val)
            if not merged:
                print("WARNING: audio merge failed, final video has no music", file=sys.stderr)
        return True
    else:
        print(f"ERROR: FFmpeg failed with exit code {return_code}", file=sys.stderr)
        print("FFmpeg Stderr Output:", file=sys.stderr)
        print("".join(stderr_log), file=sys.stderr)
        return False

def main():
    parser = argparse.ArgumentParser(description="Apply timing speed ramping templates and image overlay using FFmpeg.")
    parser.add_argument("--input", required=True, help="Path to input video file")
    parser.add_argument("--output", required=True, help="Path to output video file")
    parser.add_argument("--mode", choices=["input", "output"], default="output", 
                        help="How timing template is interpreted (default: output)")
    parser.add_argument("--slow-factor", type=float, default=0.5, 
                        help="Speed factor for slow-motion segments (default: 0.5)")
    parser.add_argument("--fast-factor", type=float, default=2.0, 
                        help="Speed factor for fast segments (default: 2.0)")
    parser.add_argument("--audio", default=None,
                        help="Path to an audio file to merge into the final video (optional)")
    parser.add_argument("--audio-start", type=float, default=0.0,
                        help="Start offset in seconds for merged audio track")
    parser.add_argument("--audio-end", type=float, default=None,
                        help="End offset in seconds for cropped audio track")
    parser.add_argument("--overlay", default=None,
                        help="Path to frame overlay image (PNG/SVG) to burn onto the video")
    parser.add_argument("--overlay-opacity", type=float, default=1.0,
                        help="Opacity of the frame overlay (0.0 to 1.0)")
    parser.add_argument("--enable-reverse", action="store_true",
                        help="Enable video reversal for a specified time window")
    parser.add_argument("--reverse-start", type=float, default=None,
                        help="Start time in seconds for video reversal")
    parser.add_argument("--reverse-end", type=float, default=None,
                        help="End time in seconds for video reversal")
    parser.add_argument("--aspect", choices=["portrait", "landscape", "fit"], default=None,
                        help="Target aspect ratio ('portrait' for 1080x1920, 'landscape' for 1920x1080)")
    parser.add_argument("--target-width", type=int, default=None,
                        help="Target output video pixel width (e.g. 1080)")
    parser.add_argument("--target-height", type=int, default=None,
                        help="Target output video pixel height (e.g. 1920)")
                        
    args = parser.parse_args()
    
    if not os.path.exists(args.input):
        print(f"ERROR: Input video path does not exist: {args.input}", file=sys.stderr)
        sys.exit(1)
        
    success = process_video(args)
    sys.exit(0 if success else 1)

if __name__ == "__main__":
    main()
