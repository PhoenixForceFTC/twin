package com.qualcomm.robotcore.hardware;

public interface DcMotor extends DcMotorSimple {
    enum ZeroPowerBehavior { BRAKE, FLOAT }
    enum RunMode { RUN_WITHOUT_ENCODER, RUN_USING_ENCODER, STOP_AND_RESET_ENCODER }
    int getCurrentPosition();
    void setZeroPowerBehavior(ZeroPowerBehavior behavior);
    ZeroPowerBehavior getZeroPowerBehavior();
    void setMode(RunMode mode);
    RunMode getMode();
}
