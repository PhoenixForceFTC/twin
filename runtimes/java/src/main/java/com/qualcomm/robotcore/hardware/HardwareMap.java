package com.qualcomm.robotcore.hardware;

import java.util.List;
import java.util.Map;

public final class HardwareMap {
    private final Map<String, ?> devices;
    public HardwareMap(Map<String, ?> devices) { this.devices = Map.copyOf(devices); }

    public <T> T get(Class<? extends T> type, String name) {
        Object device = devices.get(name);
        if (device == null) {
            String label = type == DcMotor.class ? "drive motor" : type.getSimpleName();
            throw new MappingException("Missing " + label + " " + name);
        }
        if (!type.isInstance(device) || type == Object.class)
            throw new MappingException("Expected " + type.getSimpleName() + " for " + name
                    + ", found " + device.getClass().getSimpleName());
        return type.cast(device);
    }

    public <T> List<T> getAll(Class<? extends T> type) {
        if (!java.util.Set.of(DcMotor.class, DcMotorEx.class, DcMotorSimple.class, Servo.class, IMU.class,
                DistanceSensor.class, TouchSensor.class, com.qualcomm.hardware.lynx.LynxModule.class).contains(type))
            throw new MappingException("Unsupported hardware type " + type.getName());
        return devices.values().stream().filter(type::isInstance).map(type::cast)
                .collect(java.util.stream.Collectors.toList());
    }

    public static final class MappingException extends IllegalArgumentException {
        public MappingException(String message) { super(message); }
    }
}
