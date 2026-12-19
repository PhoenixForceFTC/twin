package com.qualcomm.robotcore.hardware;

public interface PwmControl {
    final class PwmRange {
        public final double usPulseLower, usPulseUpper;
        public PwmRange(double lower, double upper) {
            usPulseLower = lower;
            usPulseUpper = upper;
        }
    }
    void setPwmRange(PwmRange range);
    PwmRange getPwmRange();
}
