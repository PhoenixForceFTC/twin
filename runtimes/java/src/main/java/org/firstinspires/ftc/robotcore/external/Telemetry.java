package org.firstinspires.ftc.robotcore.external;

public interface Telemetry {
    interface Item {
        String getCaption();
    }

    Item addData(String caption, Object value);
    Item addData(String caption, String format, Object... args);
    boolean update();
}
