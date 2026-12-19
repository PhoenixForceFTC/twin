package com.qualcomm.robotcore.util;

import java.util.concurrent.TimeUnit;
import twin.link.SimClock;

public class ElapsedTime {
    public enum Resolution { SECONDS, MILLISECONDS }
    private final Resolution resolution;
    private long start;

    public ElapsedTime() { this(Resolution.SECONDS); }
    public ElapsedTime(Resolution resolution) {
        this.resolution = java.util.Objects.requireNonNull(resolution);
        reset();
    }
    public void reset() { start = SimClock.nanos(); }
    public long nanoseconds() { return SimClock.nanos() - start; }
    public double seconds() { return nanoseconds() / 1e9; }
    public double milliseconds() { return nanoseconds() / 1e6; }
    public double time() { return resolution == Resolution.SECONDS ? seconds() : milliseconds(); }
    public long time(TimeUnit unit) { return unit.convert(nanoseconds(), TimeUnit.NANOSECONDS); }
    public Resolution getResolution() { return resolution; }
}
