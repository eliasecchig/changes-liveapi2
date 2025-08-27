/**
 * Copyright 2024 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import React, { RefObject, useRef, useEffect, useState } from "react";
import { useLiveAPIContext } from "../../contexts/LiveAPIContext";
import cn from "classnames";
import "./main-content.scss";

interface MainContentProps {
  videoRef: RefObject<HTMLVideoElement>;
  videoStream: MediaStream | null;
}

export default function MainContent({ videoRef, videoStream }: MainContentProps) {
  const { connected, volume } = useLiveAPIContext();
  const animationFrameRef = useRef<number>();
  const lastVolumeRef = useRef<number>(0);
  const volumeHistoryRef = useRef<number[]>(Array(12).fill(0));
  const timeRef = useRef<number>(0);
  const [, forceUpdate] = useState({});

  // Debug video stream
  React.useEffect(() => {
    console.log('MainContent video stream changed:', {
      hasVideoStream: !!videoStream,
      hasVideoRef: !!videoRef?.current,
      videoRefCurrent: videoRef?.current,
      streamTracks: videoStream?.getTracks()?.length || 0
    });
  }, [videoStream, videoRef]);

  // Update volume reference
  useEffect(() => {
    lastVolumeRef.current = volume;
    console.log('Volume updated:', volume); // Debug log
  }, [volume]);

  // Start/stop animation loop based on connection
  useEffect(() => {
    if (!connected) {
      // Reset visualization when disconnected
      volumeHistoryRef.current = Array(12).fill(0);
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      return;
    }

    const updateBars = () => {
      const currentVolume = lastVolumeRef.current;
      timeRef.current += 1;
      
      console.log('Animation frame - Volume:', currentVolume, 'Time:', timeRef.current); // Debug
      
      // Simulate different frequency bands with wave-like motion
      volumeHistoryRef.current = volumeHistoryRef.current.map((prevVolume, index) => {
        // Create wave-like motion across bars
        const waveOffset = Math.sin((timeRef.current * 0.1) + (index * 0.5)) * 0.3;
        const dampening = 0.7; // Smoothing factor
        
        // Base volume with wave motion
        let targetVolume = currentVolume + waveOffset + (Math.random() * 0.2 - 0.1);
        
        // If volume is very low, create some movement anyway
        if (currentVolume < 0.1) {
          targetVolume = Math.sin((timeRef.current * 0.05) + (index * 0.8)) * 0.3 + 0.2;
        }
        
        // Different frequency characteristics for each bar
        const frequency = 0.5 + (index / 12) * 1.5;
        targetVolume *= frequency;
        
        // Ensure positive values
        targetVolume = Math.max(0, targetVolume);
        
        // Smooth transition
        return prevVolume * dampening + targetVolume * (1 - dampening);
      });

      // Force a re-render to update the visualizer
      forceUpdate({});

      if (connected) {
        animationFrameRef.current = requestAnimationFrame(updateBars);
      }
    };

    updateBars();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [connected]);

  return (
    <div className="main-content">
      {/* Video Display */}
      <div className="video-container">
        <video
          className={cn("stream", {
            hidden: !videoRef.current || !videoStream,
          })}
          ref={videoRef}
          autoPlay
          playsInline
          onLoadedMetadata={() => console.log('Video metadata loaded')}
          onCanPlay={() => console.log('Video can play')}
          onError={(e) => console.error('Video error:', e)}
        />
      </div>

      {/* Minimal Audio Visualizer - Only when connected */}
      {connected && (
        <div className="minimal-audio-visualizer">
          {Array.from({ length: 20 }, (_, index) => {
            const barVolume = volumeHistoryRef.current[Math.floor(index * 12 / 20)] || 0;
            const baseHeight = 12;
            const maxHeight = 60;
            const barHeight = Math.max(baseHeight, Math.min(maxHeight, baseHeight + (barVolume * 200)));
            const opacity = Math.max(0.4, Math.min(1, 0.4 + (barVolume * 1.2)));
            
            return (
              <div
                key={index}
                className="mini-bar"
                style={{
                  height: `${barHeight}px`,
                  opacity: opacity,
                  transition: 'height 0.15s ease-out, opacity 0.15s ease-out',
                  background: barVolume > 0.1 ? 
                    `linear-gradient(to top, var(--accent-blue), rgba(31, 148, 255, ${0.8 + barVolume * 0.2}))` : 
                    'var(--accent-blue)',
                  boxShadow: barVolume > 0.2 ? 
                    `0 0 ${8 + barVolume * 12}px rgba(31, 148, 255, ${0.4 + barVolume * 0.3})` :
                    '0 0 8px rgba(31, 148, 255, 0.3)'
                }}
              />
            );
          })}
        </div>
      )}

    </div>
  );
}