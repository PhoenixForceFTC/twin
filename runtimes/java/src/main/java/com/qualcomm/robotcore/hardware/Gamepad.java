package com.qualcomm.robotcore.hardware;

public class Gamepad {
    public static final int ID_UNASSOCIATED = -1;
    public int id = ID_UNASSOCIATED;
    public float left_stick_x, left_stick_y, right_stick_x, right_stick_y;
    public float left_trigger, right_trigger;
    public boolean a, b, x, y, left_bumper, right_bumper, dpad_up, dpad_down, dpad_left, dpad_right;
    public boolean start, back, left_stick_button, right_stick_button;
    public int getGamepadId() { return id; }
}
