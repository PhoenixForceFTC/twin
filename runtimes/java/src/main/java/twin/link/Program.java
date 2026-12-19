package twin.link;

import static java.nio.charset.StandardCharsets.UTF_8;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.Comparator;
import java.util.concurrent.TimeUnit;

/** CLI-only source authorization. No request can choose a path or a classpath. */
record Program(Path root, Path jar, String name) implements AutoCloseable {
    static Program compile(Path source, String name) throws Exception {
        source = source.toRealPath();
        Protocol.check(name.length() <= 128 && name.matches(Protocol.PROGRAM), "Invalid class name");
        String file = name.substring(name.lastIndexOf('.') + 1) + ".java";
        Protocol.check(source.getFileName().toString().equals(file) && Files.isRegularFile(source)
                && Files.size(source) <= 262144, "Expected " + file + " (maximum 256 KiB)");
        return build(name, file, java.util.Map.of(file, Files.readString(source)));
    }

    static Program build(String name, String file, java.util.Map<String, String> sources) throws Exception {
        Path jar = Path.of(Program.class.getProtectionDomain().getCodeSource().getLocation().toURI());
        var program = new Program(Files.createTempDirectory("twin-link-"), jar, name);
        try {
            Path src = Files.createDirectory(program.root.resolve("src"));
            for (var entry : sources.entrySet()) {
                Path target = src.resolve(entry.getKey()).normalize();
                Protocol.check(target.startsWith(src), "Invalid source path");
                Files.createDirectories(target.getParent());
                Files.writeString(target, entry.getValue(), StandardOpenOption.CREATE_NEW);
            }
            Files.createDirectory(program.root.resolve("classes"));
            Files.createDirectory(program.root.resolve("worker"));
            Process compiler = command("javac", "-J-Xmx128m", "--release", "21", "-proc:none",
                    "-J-Duser.language=en", "-encoding", "UTF-8", "-classpath", jar.toString(),
                    "-sourcepath", "src", "-d", "classes", "src/" + file)
                    .directory(program.root.toFile()).redirectErrorStream(true).start();
            try {
                // Never wait on unbounded compiler diagnostics or spool them to disk.
                var diagnostics = new java.io.ByteArrayOutputStream();
                Thread reader = Thread.startVirtualThread(() -> {
                    try (var in = compiler.getInputStream()) {
                        diagnostics.write(in.readNBytes(4096));
                        in.transferTo(java.io.OutputStream.nullOutputStream());
                    } catch (IOException ignored) {
                        // Forced compiler shutdown closes the pipe.
                    }
                });
                if (!compiler.waitFor(15, TimeUnit.SECONDS)) throw new IOException("javac timed out");
                reader.join();
                if (compiler.exitValue() != 0) throw new IOException("javac failed\n" + diagnostics.toString(UTF_8));
            } finally {
                kill(compiler);
            }
            return program;
        } catch (Exception failure) {
            program.close();
            throw failure;
        }
    }

    private static ProcessBuilder command(String tool, String... args) {
        String executable = System.getProperty("os.name").startsWith("Windows") ? tool + ".exe" : tool;
        var builder = new ProcessBuilder(Path.of(System.getProperty("java.home"), "bin", executable).toString());
        builder.command().addAll(java.util.List.of(args));
        builder.environment().keySet().retainAll(java.util.Set.of("SystemRoot", "TEMP", "TMP", "TMPDIR"));
        return builder;
    }

    Process launch() throws IOException {
        String path = jar + File.pathSeparator + root.resolve("classes");
        return command("java", "-Xmx96m", "-Djava.awt.headless=true", "-cp", path, Worker.class.getName())
                .directory(root.resolve("worker").toFile()).redirectError(ProcessBuilder.Redirect.DISCARD).start();
    }

    static void kill(Process process) {
        if (process == null) return;
        process.descendants().forEach(ProcessHandle::destroyForcibly);
        process.destroyForcibly();
        try {
            process.waitFor(1, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    public void close() throws IOException {
        try (var files = Files.walk(root)) {
            for (Path path : files.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(path);
        }
    }
}
