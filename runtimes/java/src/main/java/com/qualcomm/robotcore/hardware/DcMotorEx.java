package com.qualcomm.robotcore.hardware;

public interface DcMotorEx extends DcMotor {
    void setVelocity(double ticksPerSecond);
    double getVelocity();
}
