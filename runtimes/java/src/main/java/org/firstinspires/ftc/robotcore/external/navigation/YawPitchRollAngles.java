package org.firstinspires.ftc.robotcore.external.navigation;

public final class YawPitchRollAngles {
    private final double yaw;
    private final long time;
    public YawPitchRollAngles(double radians, long time) {
        yaw = radians - 2 * Math.PI * Math.floor((radians + Math.PI) / (2 * Math.PI));
        this.time = time;
    }
    public double getYaw(AngleUnit unit) { return unit.fromRadians(yaw); }
    public long getAcquisitionTime() { return time; }
}
