package com.qualcomm.robotcore.hardware;

import org.firstinspires.ftc.robotcore.external.navigation.*;

public interface IMU {
    YawPitchRollAngles getRobotYawPitchRollAngles();
    AngularVelocity getRobotAngularVelocity(AngleUnit unit);
    void resetYaw();
}
