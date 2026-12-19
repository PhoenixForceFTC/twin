package org.firstinspires.ftc.robotcore.external.navigation;

public enum AngleUnit {
    DEGREES, RADIANS;
    public double fromRadians(double value) { return this == RADIANS ? value : Math.toDegrees(value); }
}
