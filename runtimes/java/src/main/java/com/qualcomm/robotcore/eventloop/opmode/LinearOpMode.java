package com.qualcomm.robotcore.eventloop.opmode;

import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import twin.link.SimClock;

/** One permit hands the current snapshot to user code. The other returns a coherent batch. */
public abstract class LinearOpMode extends OpMode {
    private final Semaphore resume = new Semaphore(0), boundary = new Semaphore(0);
    private volatile boolean started, stopping, finished;
    private Throwable failure;
    private long lastPoll = -1;

    public abstract void runOpMode() throws InterruptedException;

    @Override public final void init() {
        Thread.ofPlatform().name("TWIN OpMode").start(() -> {
            try {
                runOpMode();
            } catch (Throwable error) {
                failure = error;
            } finally {
                finished = true;
                boundary.release();
            }
        });
        awaitBoundary();
    }

    private void awaitBoundary() {
        boundary.acquireUninterruptibly();
        if (failure != null) throw new IllegalStateException("LinearOpMode failed", failure);
    }

    private void advance() {
        if (finished) return;
        resume.release();
        awaitBoundary();
    }

    @Override public final void init_loop() { advance(); }
    // The first LOOP supplies the tick-zero gamepads before user code resumes.
    @Override public final void start() { started = true; }
    @Override public final void loop() { advance(); }
    @Override public final void stop() {
        stopping = true;
        advance();
    }

    public final boolean isStarted() { return started; }
    public final boolean isStopRequested() { return stopping; }
    public final boolean opModeInInit() { return !started && !stopping; }
    public final boolean twinFinished() { return finished; }

    public void waitForStart() {
        while (opModeInInit()) idle();
    }

    public final void idle() {
        if (stopping) return;
        boundary.release();
        resume.acquireUninterruptibly();
    }

    public final boolean opModeIsActive() {
        if (!started || stopping) return false;
        // A conventional while loop yields once per tick even without explicit idle().
        if (lastPoll == SimClock.nanos()) idle();
        lastPoll = SimClock.nanos();
        return !stopping;
    }

    public final void sleep(long milliseconds) {
        if (milliseconds < 0) throw new IllegalArgumentException("Negative sleep");
        long origin = SimClock.nanos(), duration = TimeUnit.MILLISECONDS.toNanos(milliseconds);
        while (!stopping && SimClock.nanos() - origin < duration) idle();
    }
}
