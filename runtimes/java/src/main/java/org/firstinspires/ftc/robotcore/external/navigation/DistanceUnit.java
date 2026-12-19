package org.firstinspires.ftc.robotcore.external.navigation;

public enum DistanceUnit {
    METER(1), CM(0.01), MM(0.001), INCH(0.0254);
    public static final double infinity = Double.MAX_VALUE;
    private final double meters;
    DistanceUnit(double meters) { this.meters = meters; }
    public double fromMeters(double value) { return value / meters; }
}
