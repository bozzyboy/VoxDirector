
import React, { useEffect, useState, useRef } from 'react';
import { Play, Pause, Download, Volume2, RefreshCw } from 'lucide-react';
import Visualizer from './Visualizer';
import { bufferToWave } from '../services/geminiService';

interface AudioPlayerProps {
  audioBuffer: AudioBuffer | null;
  onReset: () => void;
  fileName?: string;
}

const AudioPlayer: React.FC<AudioPlayerProps> = ({ audioBuffer, onReset, fileName = "voice-acting.wav" }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(0.8);
  
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const startTimeRef = useRef<number>(0);
  const pauseTimeRef = useRef<number>(0);
  const rafRef = useRef<number | undefined>(undefined);

  // Initialize Audio Context
  useEffect(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return () => {
        if (audioContextRef.current?.state !== 'closed') {
            audioContextRef.current?.close();
        }
    }
  }, []);

  const play = () => {
    if (!audioBuffer || !audioContextRef.current) return;

    if (audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume();
    }

    const source = audioContextRef.current.createBufferSource();
    source.buffer = audioBuffer;

    const gainNode = audioContextRef.current.createGain();
    gainNode.gain.value = volume;

    const analyser = audioContextRef.current.createAnalyser();
    analyser.fftSize = 256;

    source.connect(gainNode);
    gainNode.connect(analyser);
    analyser.connect(audioContextRef.current.destination);

    sourceRef.current = source;
    gainNodeRef.current = gainNode;
    analyserRef.current = analyser;

    // Start playing from stored pause time
    // % duration to loop effectively or stop at end
    const offset = pauseTimeRef.current % audioBuffer.duration;
    source.start(0, offset);
    startTimeRef.current = audioContextRef.current.currentTime - offset;

    setIsPlaying(true);

    source.onended = () => {
      // Only set playing to false if we naturally ended, not manually stopped
      if (audioContextRef.current && audioContextRef.current.currentTime > startTimeRef.current + audioBuffer.duration - 0.1) {
          setIsPlaying(false);
          pauseTimeRef.current = 0;
      }
    };
  };

  const pause = () => {
    if (sourceRef.current) {
      sourceRef.current.stop();
      sourceRef.current.disconnect();
      if (audioContextRef.current) {
          pauseTimeRef.current = audioContextRef.current.currentTime - startTimeRef.current;
      }
      setIsPlaying(false);
    }
  };

  const togglePlay = () => {
    if (isPlaying) {
      pause();
    } else {
      play();
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
      const time = parseFloat(e.target.value);
      pauseTimeRef.current = time;
      setCurrentTime(time);
      if(isPlaying) {
          pause();
          play();
      }
  };

  const handleVolume = (e: React.ChangeEvent<HTMLInputElement>) => {
      const vol = parseFloat(e.target.value);
      setVolume(vol);
      if (gainNodeRef.current) {
          gainNodeRef.current.gain.value = vol;
      }
  };

  const handleDownload = () => {
    if (!audioBuffer) return;
    try {
        const blob = bufferToWave(audioBuffer);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    } catch (e) {
        console.error("Download failed", e);
        alert("Could not download audio.");
    }
  };

  // Update progress bar
  useEffect(() => {
    const updateProgress = () => {
      if (isPlaying && audioContextRef.current) {
        const played = audioContextRef.current.currentTime - startTimeRef.current;
        setCurrentTime(played);
        rafRef.current = requestAnimationFrame(updateProgress);
      }
    };

    if (isPlaying) {
      rafRef.current = requestAnimationFrame(updateProgress);
    } else {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    }
    return () => {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying]);

  if (!audioBuffer) return null;

  const duration = audioBuffer.duration;
  const formatTime = (t: number) => {
    const mins = Math.floor(t / 60);
    const secs = Math.floor(t % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div className="bg-slate-800 rounded-2xl p-6 shadow-xl border border-slate-700 w-full max-w-2xl mx-auto mt-4">
      <div className="mb-6">
        <Visualizer analyser={analyserRef.current} isPlaying={isPlaying} />
      </div>

      <div className="space-y-4">
        {/* Progress Bar */}
        <div className="flex items-center gap-3 text-xs text-slate-400 font-mono">
            <span>{formatTime(currentTime)}</span>
            <input 
                type="range" 
                min={0} 
                max={duration} 
                value={currentTime} 
                onChange={handleSeek}
                className="flex-1 h-1 bg-slate-600 rounded-lg appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-blue-500"
            />
            <span>{formatTime(duration)}</span>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
                <button 
                    onClick={togglePlay}
                    className="w-12 h-12 flex items-center justify-center rounded-full bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-900/50 transition-all hover:scale-105 active:scale-95"
                >
                    {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" className="ml-1"/>}
                </button>
                
                <button 
                    onClick={handleDownload}
                    className="p-2 text-slate-400 hover:text-white transition-colors"
                    title="Download WAV"
                >
                    <Download size={20} />
                </button>
            </div>

            <div className="flex items-center gap-2 bg-slate-700/50 p-2 rounded-full px-4">
                <Volume2 size={16} className="text-slate-400" />
                <input 
                    type="range" 
                    min="0" 
                    max="1" 
                    step="0.05" 
                    value={volume}
                    onChange={handleVolume}
                    className="w-20 h-1 bg-slate-600 rounded-lg appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-slate-300"
                />
            </div>
        </div>
      </div>
    </div>
  );
};

export default AudioPlayer;
