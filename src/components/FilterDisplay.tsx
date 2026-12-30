import { useEffect, useRef, memo, useState } from "react";
import { context } from "tone";
import { FilterDisplayProps } from "../types";
import {
  getXofFrequency,
  getFrequencyOfX,
  dbToY,
  calculateFilterFrequency,
  markAsInteracting,
} from "../utils";
import "../styles/FilterDisplay.css";

const FilterDisplay = ({
  type,
  rolloff,
  q,
  freq,
  gain,
  isPlaying,
  fft,
  onFrequencyChange,
}: FilterDisplayProps) => {
  const width = 256;
  const height = 156;
  const dbScale = 40;
  const minFreq = 20;
  const maxFreq = 20000;
  const dotRadius = 5;
  const canvas = useRef<HTMLCanvasElement>(null);

  const canvas2 = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<SVGSVGElement>(null);
  const [audioData, setAudioData] = useState<Float32Array>();
  const [isDragging, setIsDragging] = useState(false);
  const rafId = useRef<number>(0);
  const latestFreqRef = useRef(freq);
  latestFreqRef.current = freq;
  const latestOnFrequencyChangeRef = useRef(onFrequencyChange);
  latestOnFrequencyChangeRef.current = onFrequencyChange;

  useEffect(() => {
    const updateFrequencyFromEvent = (event: MouseEvent | TouchEvent) => {
      const bounding = overlayRef.current?.getBoundingClientRect();
      const newFreq = calculateFilterFrequency(
        event,
        width,
        bounding,
        minFreq,
        maxFreq
      );
      if (newFreq !== undefined && newFreq !== latestFreqRef.current) {
        latestOnFrequencyChangeRef.current?.(newFreq);
      }
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (event.cancelable) {
        event.preventDefault();
        event.stopPropagation();
      }
      setIsDragging(true);
      markAsInteracting(overlayRef, true);
      updateFrequencyFromEvent(event);
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (event.cancelable) {
        event.preventDefault();
      }
      updateFrequencyFromEvent(event);
    };

    const handleTouchEnd = () => {
      setIsDragging(false);
      markAsInteracting(overlayRef, false);
    };

    const handleMouseDown = (event: MouseEvent) => {
      event.preventDefault();
      setIsDragging(true);
      markAsInteracting(overlayRef, true);
      updateFrequencyFromEvent(event);
    };

    const handleMouseMove = (event: MouseEvent) => {
      event.preventDefault();
      if (isDragging) {
        updateFrequencyFromEvent(event);
      }
    };

    const handleMouseUp = (event: MouseEvent) => {
      event.preventDefault();
      if (isDragging) {
        setIsDragging(false);
        markAsInteracting(overlayRef, false);
      }
    };

    if (isDragging) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
    }

    const current = overlayRef.current;
    if (current) {
      current.addEventListener("touchstart", handleTouchStart, {
        passive: false,
      });
      current.addEventListener("touchmove", handleTouchMove, {
        passive: false,
      });
      current.addEventListener("touchend", handleTouchEnd);
      current.addEventListener("touchcancel", handleTouchEnd);
      current.addEventListener("mousedown", handleMouseDown);

      return () => {
        current.removeEventListener("touchstart", handleTouchStart);
        current.removeEventListener("touchmove", handleTouchMove);
        current.removeEventListener("touchend", handleTouchEnd);
        current.removeEventListener("touchcancel", handleTouchEnd);
        current.removeEventListener("mousedown", handleMouseDown);
        window.removeEventListener("mousemove", handleMouseMove);
        window.removeEventListener("mouseup", handleMouseUp);
      };
    }
  }, [isDragging]);

  useEffect(() => {
    return () => {
      markAsInteracting(overlayRef, false);
    };
  }, []);

  useEffect(() => {
    const tick = () => {
      const data = fft.getValue();
      setAudioData(data);
      rafId.current = requestAnimationFrame(tick);
    };
    if (isPlaying) rafId.current = requestAnimationFrame(tick);
    else {
      const context = canvas2.current?.getContext("2d");
      if (context) {
        context.clearRect(0, 0, width, height);
      }
    }

    return () => {
      cancelAnimationFrame(rafId.current);
    };
  }, [fft, isPlaying]);

  useEffect(() => {
    const draw = () => {
      const middle = height / 2;
      const pixelsPerDb = middle / dbScale;
      const context = canvas2.current?.getContext("2d");
      if (context && audioData) {
        context.lineWidth = 1;
        context.clearRect(0, 0, width, height);
        let path = new Path2D();
        path.moveTo(0, height);
        for (let i = 0; i < audioData.length; i++) {
          const db = audioData[i] + dbScale;
          const y = dbToY(db, middle, pixelsPerDb);
          let x = getXofFrequency(fft.getFrequencyOfIndex(i), width);
          if (x < 0) x = 0;
          path.lineTo(x, y);
        }
        path.lineTo(width, height);
        path.lineTo(0, height);
        path.closePath();
        const gradient = context.createLinearGradient(0, 0, width, 0);
        gradient.addColorStop(0, "darkblue");
        gradient.addColorStop(0.5, "blue");
        gradient.addColorStop(0.95, "deepskyblue");
        context.fillStyle = gradient;
        context.fill(path);
      }
    };
    draw();
  }, [audioData, fft]);

  useEffect(() => {
    const middle = height / 2;
    const pixelsPerDb = middle / dbScale;
    const context = canvas.current?.getContext("2d");
    if (context) {
      const freqValues = new Float32Array(width);
      for (let i = 0; i < width; i++) {
        freqValues[i] = getFrequencyOfX(i, width);
      }
      const response = getFreqResponse(
        freqValues,
        type,
        rolloff,
        q,
        freq,
        gain
      );

      //draw box
      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, width, height);

      //draw frequency scale
      context.lineWidth = 1;
      context.strokeStyle = "gray";
      context.beginPath();
      for (let i = 100; i <= 10000; i = i * 10) {
        const freqX = getXofFrequency(i, width);
        context.moveTo(freqX, 0);
        context.lineTo(freqX, height - 12);
        context.stroke();

        let unit = "Hz";
        let value = i;
        if (i >= 1000) {
          value = value / 1000;
          unit = "KHz";
        }
        context.font = "9px Helvetica";
        context.fillStyle = "lightgray";
        context.textAlign = "center";
        context.fillText(value + unit, freqX, height - 3);
      }

      //draw dbScale
      context.lineWidth = 1;
      context.strokeStyle = "gray";
      context.beginPath();
      for (let i = -dbScale + 10; i < dbScale; i = i + 10) {
        let y = dbToY(i, middle, pixelsPerDb);
        context.moveTo(0, y);
        context.lineTo(width, y);
        context.stroke();
      }

      //draw frequency response graph
      context.strokeStyle = "cyan";
      context.lineWidth = 2;
      context.beginPath();

      for (let i = 0; i < width; i++) {
        const db = dbScale * Math.log10(response[i]);
        context.lineTo(i, dbToY(db, middle, pixelsPerDb));
      }
      context.stroke();
    }
  }, [type, rolloff, q, freq, gain]);

  const clampedFreq = Math.max(minFreq, Math.min(maxFreq, freq));
  const dotX = getXofFrequency(clampedFreq, width);
  const dotY = getCutoffY(
    type,
    rolloff,
    q,
    clampedFreq,
    gain,
    height,
    dbScale,
    dotRadius
  );

  return (
    <div className="filter-display-container">
      <div className="holder" />
      <canvas
        className="filter-display"
        ref={canvas}
        width={width}
        height={height}
      />
      <canvas
        className="visualiser"
        ref={canvas2}
        width={width}
        height={height}
      />
      <svg
        className="filter-display-overlay"
        ref={overlayRef}
        width={width}
        height={height}
        data-testid="filter-display-overlay"
      >
        <circle
          className="cutoff-dot"
          cx={dotX}
          cy={dotY}
          r={isDragging ? dotRadius + 1 : dotRadius}
          data-testid="cutoff-dot"
        />
      </svg>
    </div>
  );
};

const getFreqResponse = (
  freqValues: Float32Array,
  type: string,
  rolloff: number,
  q: number,
  freq: number,
  gain: number
) => {
  const len = freqValues.length;

  //setup filter clone and get frequency response
  const magValues = new Float32Array(len).fill(1);
  const phaseValues = new Float32Array(len);
  const filterClone = context.createBiquadFilter();
  if (filterClone && typeof filterClone.getFrequencyResponse === "function") {
    filterClone.type = type as BiquadFilterType;
    filterClone.Q.value = q;
    filterClone.frequency.value = freq;
    filterClone.gain.value = gain;
    filterClone.getFrequencyResponse(freqValues, magValues, phaseValues);
  }

  //get number of times to nest filter response to handle rolloff
  const numFilters = Math.log(Math.abs(rolloff) / 12) / Math.log(2) + 1;

  //collect total response of all the filters
  const totalResponse = new Float32Array(len).fill(1);
  for (let x = 1; x <= numFilters; x++) {
    magValues.forEach((val, i) => (totalResponse[i] *= val));
  }
  return totalResponse;
};

const getCutoffY = (
  type: string,
  rolloff: number,
  q: number,
  freq: number,
  gain: number,
  height: number,
  dbScale: number,
  dotRadius: number
) => {
  const middle = height / 2;
  const pixelsPerDb = middle / dbScale;
  const response = getFreqResponse(
    new Float32Array([freq]),
    type,
    rolloff,
    q,
    freq,
    gain
  );
  const db = response[0] > 0 ? dbScale * Math.log10(response[0]) : -dbScale;
  const rawY = dbToY(db, middle, pixelsPerDb);
  const minY = dotRadius + 1;
  const maxY = height - 12 - dotRadius - 1;
  return Math.max(minY, Math.min(maxY, rawY));
};

export default memo(FilterDisplay);
