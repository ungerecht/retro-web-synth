import { useState } from "react";
import { fireEvent, render } from "@testing-library/react";
import "@testing-library/jest-dom";
import { context as toneContext } from "tone";

import FilterDisplay from "../FilterDisplay";
import FilterControls from "../FilterControls";
import { OptionsContext } from "../../contexts/OptionsContext";
import { defaults } from "../../presets";
import { getXofFrequency, getFrequencyOfX } from "../../utils";

const mockFft = {
  getValue: () => new Float32Array(512),
  getFrequencyOfIndex: (i: number) => i * 40,
};

const createMockCanvasContext = () => ({
  imageSmoothingEnabled: false,
  lineWidth: 1,
  strokeStyle: "",
  fillStyle: "",
  font: "",
  textAlign: "",
  clearRect: jest.fn(),
  beginPath: jest.fn(),
  moveTo: jest.fn(),
  lineTo: jest.fn(),
  stroke: jest.fn(),
  fillText: jest.fn(),
  createLinearGradient: jest.fn(() => ({ addColorStop: jest.fn() })),
  fill: jest.fn(),
});

const mockBoundingRect = (el: Element, left = 100, width = 256) => {
  Object.defineProperty(el, "getBoundingClientRect", {
    configurable: true,
    value: () => ({
      left,
      x: left,
      width,
      top: 0,
      y: 0,
      height: 156,
      right: left + width,
      bottom: 156,
      toJSON: () => {},
    }),
  });
};

describe("FilterDisplay component", () => {
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  let mockCtx: ReturnType<typeof createMockCanvasContext>;

  beforeEach(() => {
    mockCtx = createMockCanvasContext();
    HTMLCanvasElement.prototype.getContext = jest.fn(() => mockCtx as any);
  });

  afterAll(() => {
    HTMLCanvasElement.prototype.getContext = originalGetContext;
  });

  test("renders cutoff dot at the x position corresponding to freq and clamps y to graph bounds", () => {
    const spy = jest.spyOn(toneContext, "createBiquadFilter").mockReturnValue({
      type: "notch",
      Q: { value: 2 },
      frequency: { value: 400 },
      gain: { value: 0 },
      getFrequencyResponse: (_freqs: Float32Array, mag: Float32Array) => {
        mag.fill(0.0001);
      },
    } as any);

    const freq = 400;
    const { getByTestId } = render(
      <FilterDisplay
        type="notch"
        rolloff={-12}
        q={2}
        freq={freq}
        gain={0}
        isPlaying={false}
        fft={mockFft as any}
      />
    );

    const dot = getByTestId("cutoff-dot");
    expect(dot.nodeName).toBe("circle");
    expect(Number(dot.getAttribute("cx"))).toBeCloseTo(
      getXofFrequency(freq, 256),
      5
    );
    // Clamped inside [dotRadius + 1, height - 12 - dotRadius - 1] => [6, 138]
    expect(Number(dot.getAttribute("cy"))).toBe(138);
    expect(mockCtx.stroke).toHaveBeenCalled();

    spy.mockRestore();
  });

  test("clicking and dragging horizontally updates cutoff frequency and stops on mouseup", () => {
    const onFrequencyChange = jest.fn();
    const { getByTestId } = render(
      <FilterDisplay
        type="lowpass"
        rolloff={-12}
        q={2}
        freq={400}
        gain={0}
        isPlaying={false}
        fft={mockFft as any}
        onFrequencyChange={onFrequencyChange}
      />
    );

    const overlay = getByTestId("filter-display-overlay");
    mockBoundingRect(overlay, 100, 256);

    fireEvent.mouseDown(overlay, { clientX: 228 });
    expect(onFrequencyChange).toHaveBeenLastCalledWith(
      Math.round(getFrequencyOfX(128, 256))
    );
    expect(overlay).toHaveClass("dragging");
    expect(document.body).toHaveClass("interacting");

    fireEvent.mouseMove(window, { clientX: 300 });
    expect(onFrequencyChange).toHaveBeenLastCalledWith(
      Math.round(getFrequencyOfX(200, 256))
    );

    // Dragging past left/right edges clamps to [20, 20000]
    fireEvent.mouseMove(window, { clientX: 50 });
    expect(onFrequencyChange).toHaveBeenLastCalledWith(20);

    fireEvent.mouseMove(window, { clientX: 500 });
    expect(onFrequencyChange).toHaveBeenLastCalledWith(20000);

    fireEvent.mouseUp(window);
    expect(overlay).not.toHaveClass("dragging");
    expect(document.body).not.toHaveClass("interacting");

    const callCountAfterMouseUp = onFrequencyChange.mock.calls.length;
    fireEvent.mouseMove(window, { clientX: 164 });
    expect(onFrequencyChange).toHaveBeenCalledTimes(callCountAfterMouseUp);
  });

  test("touching and dragging on the dot updates cutoff frequency", () => {
    const onFrequencyChange = jest.fn();
    const { getByTestId } = render(
      <FilterDisplay
        type="highpass"
        rolloff={-24}
        q={1}
        freq={400}
        gain={0}
        isPlaying={false}
        fft={mockFft as any}
        onFrequencyChange={onFrequencyChange}
      />
    );

    const overlay = getByTestId("filter-display-overlay");
    const dot = getByTestId("cutoff-dot");
    mockBoundingRect(overlay, 50, 256);

    fireEvent.touchStart(dot, { touches: [{ clientX: 114 }] });
    expect(onFrequencyChange).toHaveBeenLastCalledWith(
      Math.round(getFrequencyOfX(64, 256))
    );
    expect(overlay).toHaveClass("dragging");

    fireEvent.touchMove(dot, { touches: [{ clientX: 242 }] });
    expect(onFrequencyChange).toHaveBeenLastCalledWith(
      Math.round(getFrequencyOfX(192, 256))
    );

    fireEvent.touchEnd(dot);
    expect(overlay).not.toHaveClass("dragging");
    expect(document.body).not.toHaveClass("interacting");
  });

  test("dragging on FilterDisplay inside FilterControls updates filter, options, tooltip, and dot position", () => {
    let currentFreq = 400;
    const mockFilter = {
      type: "lowpass",
      rolloff: -12,
      frequency: {
        get value() {
          return currentFreq;
        },
        toFrequency: (v: number) => v,
      },
      get: () => ({ Q: 2, gain: 0 }),
      set: (patch: { frequency?: number }) => {
        if (patch.frequency !== undefined) {
          currentFreq = patch.frequency;
        }
      },
    };

    const Wrapper = () => {
      const [options, setOptions] = useState(() => ({
        ...defaults,
        filter: { ...defaults.filter },
      }));
      return (
        <OptionsContext.Provider value={{ options, setOptions }}>
          <FilterControls
            filter={mockFilter as any}
            isPlaying={false}
            fft={mockFft as any}
          />
        </OptionsContext.Provider>
      );
    };

    const { getByTestId, getByText } = render(<Wrapper />);
    const overlay = getByTestId("filter-display-overlay");
    const dot = getByTestId("cutoff-dot");
    mockBoundingRect(overlay, 0, 256);

    expect(getByText("400Hz")).toBeInTheDocument();
    const initialStrokeCalls = mockCtx.stroke.mock.calls.length;

    fireEvent.mouseDown(overlay, { clientX: 128 });
    const expectedFreq = Math.round(getFrequencyOfX(128, 256));
    expect(currentFreq).toBe(expectedFreq);
    expect(getByText(`${expectedFreq}Hz`)).toBeInTheDocument();
    expect(Number(dot.getAttribute("cx"))).toBeCloseTo(
      getXofFrequency(expectedFreq, 256),
      5
    );
    expect(mockCtx.stroke.mock.calls.length).toBeGreaterThan(initialStrokeCalls);

    const strokeCallsBeforeDrag = mockCtx.stroke.mock.calls.length;
    fireEvent.mouseMove(window, { clientX: 200 });
    const draggedFreq = Math.round(getFrequencyOfX(200, 256));
    expect(currentFreq).toBe(draggedFreq);
    expect(getByText(`${draggedFreq}Hz`)).toBeInTheDocument();
    expect(Number(dot.getAttribute("cx"))).toBeCloseTo(
      getXofFrequency(draggedFreq, 256),
      5
    );
    expect(mockCtx.stroke.mock.calls.length).toBeGreaterThan(
      strokeCallsBeforeDrag
    );

    fireEvent.mouseUp(window);
  });
});
