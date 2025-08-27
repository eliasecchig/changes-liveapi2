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
import { RiSidebarFoldLine, RiSidebarUnfoldLine } from "react-icons/ri";
import Select from "react-select";
import { useLiveAPIContext } from "../../contexts/LiveAPIContext";
import { useLoggerStore } from "../../utils/store-logger";
import { useScreenCapture } from "../../hooks/use-screen-capture";
import { useWebcam } from "../../hooks/use-webcam";
import { AudioRecorder } from "../../utils/audio-recorder";
import Logger, { LoggerFilterType } from "../logger/Logger";
import "./side-panel.scss";

const filterOptions = [
  { value: "conversations", label: "Conversations" },
  { value: "tools", label: "Tool Use" },
  { value: "none", label: "All" },
];

interface SidePanelProps {
  serverUrl?: string;
  userId?: string;
  onServerUrlChange?: (url: string) => void;
  onUserIdChange?: (userId: string) => void;
  onFeedbackToggle?: () => void;
  showFeedback?: boolean;
  videoRef?: React.RefObject<HTMLVideoElement>;
  onVideoStreamChange?: (stream: MediaStream | null) => void;
}

export default function SidePanel({
  serverUrl = "",
  userId = "",
  onServerUrlChange,
  onUserIdChange,
  onFeedbackToggle,
  showFeedback = false,
  videoRef,
  onVideoStreamChange,
}: SidePanelProps) {
  const { connected, client, connect, disconnect, volume } = useLiveAPIContext();
  const [open, setOpen] = useState(true);
  const [connectionExpanded, setConnectionExpanded] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
  const [isRecording, setIsRecording] = useState(false);
  const [mediaStream, setMediaStream] = useState<MediaStream | null>(null);
  const [muted, setMuted] = useState(true);
  const [inVolume, setInVolume] = useState(0);
  const [audioRecorder] = useState(() => new AudioRecorder());
  const [reconnectAttempts, setReconnectAttempts] = useState(0);
  const [lastPingTime, setLastPingTime] = useState<number>(Date.now());
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const renderCanvasRef = useRef<HTMLCanvasElement>(null);
  
  // Video streaming hooks
  const webcam = useWebcam();
  const screenCapture = useScreenCapture();
  const [activeVideoStream, setActiveVideoStream] = useState<MediaStream | null>(null);
  const loggerRef = useRef<HTMLDivElement>(null);
  const loggerLastHeightRef = useRef<number>(-1);
  const { log, logs } = useLoggerStore();

  const [textInput, setTextInput] = useState("");
  const [selectedOption, setSelectedOption] = useState<{
    value: string;
    label: string;
  } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  //scroll the log to the bottom when new logs come in
  useEffect(() => {
    if (loggerRef.current) {
      const el = loggerRef.current;
      const scrollHeight = el.scrollHeight;
      if (scrollHeight !== loggerLastHeightRef.current) {
        el.scrollTop = scrollHeight;
        loggerLastHeightRef.current = scrollHeight;
      }
    }
  }, [logs]);

  // listen for log events and store them
  useEffect(() => {
    client.on("log", log);
    return () => {
      client.off("log", log);
    };
  }, [client, log]);

  // Track connection status and setup health monitoring
  useEffect(() => {
    if (connected) {
      setConnectionStatus('connected');
      setReconnectAttempts(0);
      
      // Clear any existing reconnect timeout
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      
      // Start ping monitoring
      pingIntervalRef.current = setInterval(() => {
        setLastPingTime(Date.now());
        // You could implement a ping/pong mechanism here if the client supports it
      }, 30000); // Ping every 30 seconds
      
    } else {
      setConnectionStatus('disconnected');
      
      // Clear ping interval
      if (pingIntervalRef.current) {
        clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = null;
      }
      
      // Start auto-reconnect if we were previously connected and didn't manually disconnect
      if (reconnectAttempts < 5 && connectionStatus === 'connected') {
        const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 30000); // Exponential backoff, max 30s
        setConnectionStatus('connecting');
        
        reconnectTimeoutRef.current = setTimeout(() => {
          handleAutoReconnect();
        }, delay);
      }
    }
    
    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (pingIntervalRef.current) {
        clearInterval(pingIntervalRef.current);
      }
    };
  }, [connected, reconnectAttempts, connectionStatus]);

  // Handle media stream setup
  useEffect(() => {
    const setupMediaStream = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
          audio: true, 
          video: videoRef ? true : false 
        });
        setMediaStream(stream);
        onVideoStreamChange?.(stream);
      } catch (error) {
        console.error('Error accessing media devices:', error);
      }
    };

    if (connected && !mediaStream) {
      setupMediaStream();
    }

    return () => {
      if (mediaStream) {
        mediaStream.getTracks().forEach(track => track.stop());
        setMediaStream(null);
        onVideoStreamChange?.(null);
      }
    };
  }, [connected, mediaStream, videoRef, onVideoStreamChange]);

  // Handle video frame sending
  useEffect(() => {
    console.log('Video frame effect triggered', { 
      connected, 
      hasActiveVideoStream: !!activeVideoStream,
      hasVideoRef: !!videoRef?.current 
    });
    
    if (videoRef?.current) {
      videoRef.current.srcObject = activeVideoStream;
      console.log('Video element srcObject set', { activeVideoStream });
    }

    let timeoutId = -1;

    function sendVideoFrame() {
      const video = videoRef?.current;
      const canvas = renderCanvasRef.current;

      if (!video || !canvas) {
        console.log('Video sending blocked - missing video or canvas', { 
          hasVideo: !!video, 
          hasCanvas: !!canvas 
        });
        return;
      }

      const ctx = canvas.getContext("2d")!;
      canvas.width = video.videoWidth * 0.25;
      canvas.height = video.videoHeight * 0.25;
      
      if (canvas.width + canvas.height > 0) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const base64 = canvas.toDataURL("image/jpeg", 1.0);
        const data = base64.slice(base64.indexOf(",") + 1, Infinity);
        client.sendRealtimeInput([{ mimeType: "image/jpeg", data }]);
        console.log('Video frame sent', { 
          width: canvas.width, 
          height: canvas.height, 
          dataSize: data.length 
        });
      } else {
        console.log('Video frame skipped - no dimensions', { 
          videoWidth: video.videoWidth, 
          videoHeight: video.videoHeight 
        });
      }
      
      if (connected) {
        timeoutId = window.setTimeout(sendVideoFrame, 1000 / 0.5);
      }
    }
    if (connected && activeVideoStream !== null) {
      requestAnimationFrame(sendVideoFrame);
    }
    return () => {
      clearTimeout(timeoutId);
    };
  }, [connected, activeVideoStream, client, videoRef]);

  // Handle audio recording
  useEffect(() => {
    const onData = (base64: string) => {
      client.sendRealtimeInput([
        {
          mimeType: "audio/pcm;rate=16000",
          data: base64,
        },
      ]);
    };
    if (connected && !muted && audioRecorder) {
      audioRecorder.on("data", onData).on("volume", setInVolume).start();
    } else {
      audioRecorder.stop();
    }
    return () => {
      audioRecorder.off("data", onData).off("volume", setInVolume);
    };
  }, [connected, client, muted, audioRecorder]);

  const handleConnect = async () => {
    try {
      setConnectionStatus('connecting');
      setReconnectAttempts(0); // Reset attempts on manual connect
      await connect();
      // Enable microphone by default when connecting
      setMuted(false);
    } catch (error) {
      console.error('Connection failed:', error);
      setConnectionStatus('error');
    }
  };

  const handleDisconnect = async () => {
    try {
      // Clear reconnect attempts to prevent auto-reconnect after manual disconnect
      setReconnectAttempts(0);
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      
      await disconnect();
      if (mediaStream) {
        mediaStream.getTracks().forEach(track => track.stop());
        setMediaStream(null);
        onVideoStreamChange?.(null);
      }
    } catch (error) {
      console.error('Disconnect failed:', error);
    }
  };

  const handleAutoReconnect = async () => {
    try {
      setReconnectAttempts(prev => prev + 1);
      setConnectionStatus('connecting');
      await connect();
      // Enable microphone by default when auto-reconnecting
      setMuted(false);
    } catch (error) {
      console.error(`Auto-reconnect attempt ${reconnectAttempts + 1} failed:`, error);
      setConnectionStatus('error');
      
      // Will trigger another reconnect attempt due to the useEffect dependency
      if (reconnectAttempts < 4) {
        // Allow the useEffect to handle the next attempt
      } else {
        setConnectionStatus('error');
      }
    }
  };

  const toggleRecording = async () => {
    setMuted(!muted);
  };

  // Handle video stream changes
  const handleVideoStreamChange = async (streamType: 'webcam' | 'screen' | 'none') => {
    try {
      console.log(`Video stream change requested: ${streamType}`);
      
      // Stop current video stream
      if (activeVideoStream) {
        console.log('Stopping existing video stream');
        activeVideoStream.getTracks().forEach(track => track.stop());
        setActiveVideoStream(null);
        onVideoStreamChange?.(null);
      }

      // Start new stream based on type
      if (streamType === 'webcam') {
        console.log('Starting webcam...');
        const stream = await webcam.start();
        console.log('Webcam started successfully', { tracks: stream.getTracks().length });
        setActiveVideoStream(stream);
        onVideoStreamChange?.(stream);
        screenCapture.stop(); // Stop screen capture if active
      } else if (streamType === 'screen') {
        console.log('Starting screen capture...');
        const stream = await screenCapture.start();
        console.log('Screen capture started successfully', { tracks: stream.getTracks().length });
        setActiveVideoStream(stream);
        onVideoStreamChange?.(stream);
        webcam.stop(); // Stop webcam if active
      }
    } catch (error) {
      console.error(`Failed to start ${streamType}:`, error);
    }
  };

  const handleSubmit = () => {
    client.send([{ text: textInput }]);

    setTextInput("");
    if (inputRef.current) {
      inputRef.current.innerText = "";
    }
  };

  return (
    <div className={`side-panel ${open ? "open" : ""}`}>
      <canvas style={{ display: "none" }} ref={renderCanvasRef} />
      <header className="top">
        <h2>Console</h2>
        {open ? (
          <button className="opener" onClick={() => setOpen(false)}>
            <RiSidebarFoldLine color="#b4b8bb" />
          </button>
        ) : (
          <button className="opener" onClick={() => setOpen(true)}>
            <RiSidebarUnfoldLine color="#b4b8bb" />
          </button>
        )}
      </header>
      
      {/* Connection Settings Section */}
      <section className="connection-settings">
        <button 
          className="connection-expander"
          onClick={() => setConnectionExpanded(!connectionExpanded)}
        >
          Connection Settings
          <span>{connectionExpanded ? '▼' : '▶'}</span>
        </button>
        {connectionExpanded && open && (
          <div className="connection-content">
            <div className="setting-group">
              <label htmlFor="server-url">Server URL</label>
              <input
                id="server-url"
                type="text"
                value={serverUrl}
                onChange={(e) => onServerUrlChange?.(e.target.value)}
                placeholder="ws://localhost:8000/"
                className="setting-input"
              />
            </div>
            <div className="setting-group">
              <label htmlFor="user-id">User ID</label>
              <input
                id="user-id"
                type="text"
                value={userId}
                onChange={(e) => onUserIdChange?.(e.target.value)}
                placeholder="user123"
                className="setting-input"
              />
            </div>
            <button 
              onClick={onFeedbackToggle}
              className="feedback-button"
            >
              {showFeedback ? 'Hide Feedback' : 'Send Feedback'}
            </button>
          </div>
        )}
      </section>

      {/* Media Controls Section */}
      <section className="media-controls">
        <div className="controls-row">
          <button
            className={cn("control-button connect-toggle", { 
              connected,
              error: connectionStatus === 'error'
            })}
            onClick={connected ? handleDisconnect : handleConnect}
            disabled={connectionStatus === 'connecting'}
            title={
              connectionStatus === 'error' ? 'Retry connection' :
              connected ? 'Disconnect' : 'Connect'
            }
          >
            <span className="material-symbols-outlined">
              {connectionStatus === 'connecting' ? 'sync' : 
               connectionStatus === 'error' ? 'refresh' :
               connected ? 'stop' : 'play_arrow'}
            </span>
          </button>
          
          <button
            className={cn("control-button", { active: !muted })}
            onClick={toggleRecording}
            disabled={!connected}
            title={muted ? 'Unmute microphone' : 'Mute microphone'}
          >
            <span className="material-symbols-outlined">
              {!muted ? 'mic' : 'mic_off'}
            </span>
          </button>

          <button
            className={cn("control-button", { active: screenCapture.isStreaming })}
            onClick={() => handleVideoStreamChange(screenCapture.isStreaming ? 'none' : 'screen')}
            disabled={!connected}
            title={screenCapture.isStreaming ? 'Stop screen sharing' : 'Start screen sharing'}
          >
            <span className="material-symbols-outlined">
              {screenCapture.isStreaming ? 'cancel_presentation' : 'present_to_all'}
            </span>
          </button>

          <button
            className={cn("control-button", { active: webcam.isStreaming })}
            onClick={() => handleVideoStreamChange(webcam.isStreaming ? 'none' : 'webcam')}
            disabled={!connected}
            title={webcam.isStreaming ? 'Stop camera' : 'Start camera'}
          >
            <span className="material-symbols-outlined">
              {webcam.isStreaming ? 'videocam_off' : 'videocam'}
            </span>
          </button>
        </div>
      </section>

      <section className="indicators">
        <Select
          className="react-select"
          classNamePrefix="react-select"
          styles={{
            control: (baseStyles) => ({
              ...baseStyles,
              background: "var(--Neutral-15)",
              color: "var(--Neutral-90)",
              minHeight: "33px",
              maxHeight: "33px",
              border: 0,
            }),
            option: (styles, { isFocused, isSelected }) => ({
              ...styles,
              backgroundColor: isFocused
                ? "var(--Neutral-30)"
                : isSelected
                  ? "var(--Neutral-20)"
                  : undefined,
            }),
          }}
          defaultValue={selectedOption}
          options={filterOptions}
          onChange={(e) => {
            setSelectedOption(e);
          }}
        />
        <div className={cn("streaming-indicator", connectionStatus)}>
          {connectionStatus === 'connecting' && `🟡${open ? ` Connecting${reconnectAttempts > 0 ? ` (${reconnectAttempts}/5)` : ''}...` : ""}`}
          {connectionStatus === 'connected' && `🟢${open ? " Connected" : ""}`}
          {connectionStatus === 'disconnected' && `⚫${open ? " Disconnected" : ""}`}
          {connectionStatus === 'error' && `🔴${open ? ` Error${reconnectAttempts >= 5 ? ' (Max retries)' : ''}` : ""}`}
        </div>
      </section>
      <div className="side-panel-container" ref={loggerRef}>
        <Logger
          filter={(selectedOption?.value as LoggerFilterType) || "none"}
        />
      </div>
      <div className={cn("input-container", { disabled: !connected })}>
        <div className="input-content">
          <textarea
            className="input-area"
            ref={inputRef}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.stopPropagation();
                handleSubmit();
              }
            }}
            onChange={(e) => setTextInput(e.target.value)}
            value={textInput}
          ></textarea>
          <span
            className={cn("input-content-placeholder", {
              hidden: textInput.length,
            })}
          >
            Type&nbsp;something...
          </span>

          <button
            className="send-button material-symbols-outlined filled"
            onClick={handleSubmit}
          >
            send
          </button>
        </div>
      </div>
    </div>
  );
}
