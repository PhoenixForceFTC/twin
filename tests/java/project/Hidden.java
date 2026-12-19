package probes;

import com.qualcomm.robotcore.eventloop.opmode.*;

@Disabled
@TeleOp(name="Disabled")
public class Hidden extends OpMode {
    public void init() { throw new AssertionError("Disabled OpMode ran"); }
    public void loop() {}
}
