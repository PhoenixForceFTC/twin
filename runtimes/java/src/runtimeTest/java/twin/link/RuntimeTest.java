package twin.link;

import static twin.link.Protocol.State.*;

import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorSimple;
import com.qualcomm.robotcore.hardware.Gamepad;
import com.qualcomm.robotcore.hardware.HardwareMap;
import com.qualcomm.robotcore.hardware.PwmControl;
import com.qualcomm.robotcore.hardware.Servo;
import com.qualcomm.robotcore.util.ElapsedTime;
import java.util.Map;
import java.util.concurrent.TimeUnit;

public final class RuntimeTest {
    private static void rejects(Runnable action) {
        try {
            action.run();
            throw new AssertionError("Expected rejection");
        } catch (IllegalArgumentException | IllegalStateException expected) {
            // Invalid caller input.
        }
    }

    public static void main(String[] args) {
        var motor = new Motor();
        var map = new HardwareMap(Map.of("port", motor));
        assert map.get(DcMotor.class, "port") == map.get(DcMotorSimple.class, "port");
        rejects(() -> map.get(DcMotor.class, "Port"));
        rejects(() -> map.get(Gamepad.class, "port"));
        assert motor.getPower() == 0 && motor.getDirection() == DcMotor.Direction.FORWARD;
        motor.ticks = 85;
        motor.setDirection(DcMotor.Direction.REVERSE);
        assert motor.getCurrentPosition() == -85;
        motor.setPower(1.5);
        assert motor.getPower() == 1;
        rejects(() -> motor.setPower(Double.NaN));
        motor.configure(1000, DcMotor.ZeroPowerBehavior.BRAKE);
        motor.velocity = -250;
        motor.setVelocity(500);
        assert motor.getMode() == DcMotor.RunMode.RUN_USING_ENCODER;
        assert motor.getVelocity() == 250 && motor.command() == -0.55;
        motor.setMode(DcMotor.RunMode.STOP_AND_RESET_ENCODER);
        motor.setPower(1);
        assert motor.command() == 0 && motor.getCurrentPosition() == 0;
        motor.setMode(DcMotor.RunMode.RUN_WITHOUT_ENCODER);
        motor.ticks = 81;
        assert motor.getCurrentPosition() == 4;
        motor.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.FLOAT);
        assert motor.getZeroPowerBehavior() == DcMotor.ZeroPowerBehavior.FLOAT;

        var joint = new JointServo(0.5);
        joint.setPwmRange(new PwmControl.PwmRange(1000, 2000));
        joint.setDirection(Servo.Direction.REVERSE);
        joint.scaleRange(0.25, 0.75);
        joint.setPosition(-1);
        assert joint.getPosition() == 0 && joint.target == 0.625;
        rejects(() -> joint.scaleRange(0.8, 0.2));
        rejects(() -> joint.setPosition(Double.NaN));

        var timer = new ElapsedTime(ElapsedTime.Resolution.MILLISECONDS);
        var pedroTimer = new com.pedropathing.utils.Timer();
        SimClock.tick = 60;
        assert pedroTimer.nanoseconds() == 500_000_000L;
        assert pedroTimer.seconds() == 0.5;
        assert com.pedropathing.follower.Follower.class.getResource("/META-INF/Pedro-LICENSE.txt") != null;
        pedroTimer.reset();
        assert timer.time() == 500 && timer.seconds() == 0.5 && timer.time(TimeUnit.MICROSECONDS) == 500000;
        timer.reset();
        SimClock.tick++;
        assert timer.nanoseconds() == 8333333;
        assert pedroTimer.nanoseconds() == 8333333;
        var display = new Display();
        display.addData("value", "%.2f", 0.5);
        assert display.update();
        assert !display.update();
        assert display.collect().equals("value = 0.50\n");
        rejects(() -> display.addData("large", "x".repeat(1024)));
        String prefix = "1 " + "a".repeat(32) + " 1 ";
        var init = Protocol.parse(prefix + "init 0 robot.Driver fl fr rl rr");
        String sample = " 0 1 2 3 4 0 -0.5 0";
        var start = Protocol.parse(prefix + "start" + sample);
        var loop = Protocol.parse(prefix + "loop" + sample);
        var stop = Protocol.parse(prefix + "stop" + sample);
        assert init.next(CONNECTED) == INITIALIZED;
        assert Protocol.parse(prefix + "init_loop" + sample).next(INITIALIZED) == INITIALIZED;
        assert start.next(INITIALIZED) == RUNNING;
        assert loop.next(RUNNING) == RUNNING && loop.snapshot().leftY() == -0.5f;
        assert stop.next(INITIALIZED) == CLOSED && stop.next(RUNNING) == CLOSED;
        rejects(() -> start.next(CONNECTED));
        rejects(() -> init.next(RUNNING));
        rejects(() -> loop.next(INITIALIZED));
        rejects(() -> loop.next(CLOSED));
        rejects(() -> start.next(RUNNING));
        rejects(() -> Protocol.parse(prefix + "loop" + sample + "1.1"));
        rejects(() -> Protocol.parse(prefix + "loop" + sample.replace("-0.5", "NaN")));
        rejects(() -> Protocol.parse(prefix + "init 0 robot.Driver fl fr fl rr"));
        rejects(() -> Protocol.parse(prefix + "init 0 robot.Driver fl fr imu rr"));
        rejects(() -> Protocol.parse("2 - 0 hello 0"));
        System.out.println("Passed Java hardware, telemetry, lifecycle and codec checks");
    }
}
