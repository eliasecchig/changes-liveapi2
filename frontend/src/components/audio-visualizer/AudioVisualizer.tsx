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

import React, { useEffect, useRef, useState } from "react";
import cn from "classnames";
import "./audio-visualizer.scss";

export type AudioVisualizerProps = {
  volume: number;
  active: boolean;
  className?: string;
  variant?: 'bars' | 'wave' | 'circle' | 'pulse';
};

export default function AudioVisualizer({ 
  volume, 
  active, 
  className,
  variant = 'bars'
}: AudioVisualizerProps) {

  const renderBars = () => (
    <div className="visualizer-bars">
      {Array.from({ length: 5 }, (_, index) => (
        <div
          key={index}
          className="visualizer-bar"
        />
      ))}
    </div>
  );

  const renderWave = () => (
    <div className="visualizer-wave">
      <svg width="300" height="100" viewBox="0 0 300 100">
        <path
          className="wave-path"
          d={`M0,50 Q75,${50 - volume * 30} 150,50 T300,50`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          style={{
            filter: active ? `drop-shadow(0 0 ${volume * 10}px currentColor)` : 'none'
          }}
        />
      </svg>
    </div>
  );

  const renderCircle = () => (
    <div className="visualizer-circle">
      <div 
        className="circle-ring"
        style={{
          transform: `scale(${1 + volume * 0.5})`,
          opacity: active ? 0.8 : 0.3,
          boxShadow: active ? `0 0 ${volume * 30}px currentColor` : 'none'
        }}
      />
      <div 
        className="circle-inner"
        style={{
          transform: `scale(${0.5 + volume * 0.5})`,
          opacity: active ? 1 : 0.5,
        }}
      />
    </div>
  );

  const renderPulse = () => (
    <div className="visualizer-pulse">
      {Array.from({ length: 3 }, (_, index) => (
        <div
          key={index}
          className="pulse-ring"
          style={{
            animationDelay: `${index * 0.3}s`,
            transform: `scale(${1 + volume * (index + 1) * 0.2})`,
            opacity: active ? 0.7 - (index * 0.2) : 0.1,
          }}
        />
      ))}
    </div>
  );

  const renderVisualizer = () => {
    switch (variant) {
      case 'wave':
        return renderWave();
      case 'circle':
        return renderCircle();
      case 'pulse':
        return renderPulse();
      case 'bars':
      default:
        return renderBars();
    }
  };

  return (
    <div className={cn("audio-visualizer", className, variant, { active })}>
      {renderVisualizer()}
    </div>
  );
}