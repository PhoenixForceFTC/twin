package twin.link;

import com.sun.source.tree.*;
import com.sun.source.util.JavacTask;
import com.sun.source.util.TreeScanner;
import javax.lang.model.element.Modifier;
import javax.tools.*;
import java.io.IOException;
import java.net.URI;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.stream.Stream;

import static java.nio.charset.StandardCharsets.UTF_8;
import static twin.link.Protocol.check;

/** The only filesystem inputs are roots explicitly authorized at process launch. */
final class Project {
    private final List<Path> roots = new ArrayList<>();

    Project(String[] args) throws IOException {
        check(args.length >= 2 && args.length <= 65, "Choose trusted roots or files");
        for (int i = 1; i < args.length; i++) {
            Path path = Path.of(args[i]).toRealPath();
            Path conventional = path.resolve("TeamCode/src/main/java");
            if (Files.isDirectory(conventional)) {
                check(conventional.toRealPath().equals(conventional), "Symlink in TeamCode root");
                path = conventional;
            }
            check(Files.isDirectory(path) || path.toString().endsWith(".java"), "Expected Java source");
            roots.add(path);
        }
    }

    String description() {
        var names = new ArrayList<String>();
        for (Path path : roots) {
            String label = path.getFileName().toString();
            if (path.endsWith("TeamCode/src/main/java")) {
                Path project = path.getParent().getParent().getParent().getParent();
                label = project.getFileName() + "/TeamCode/src/main/java";
            }
            names.add(label.replaceAll("[^a-zA-Z0-9._ /-]", "_"));
        }
        String summary = String.join(" + ", names);
        check(summary.length() <= 2048, "Narrow the project selection");
        return Protocol.encode(summary);
    }

    record Candidate(String name, String kind, String annotation, boolean disabled, String label,
                     String group, List<String> requirements, String notes, String file) {
        String row() {
            return String.join(" ", name, kind, annotation, disabled ? "1" : "0",
                    Protocol.encode(label), Protocol.encode(group),
                    Protocol.encode(String.join(",", requirements)), Protocol.encode(notes));
        }
    }

    record Snapshot(String digest, Map<String, String> sources, Map<String, Candidate> modes) {
        String listing() {
            StringBuilder result = new StringBuilder(digest + " " + modes.size());
            for (Candidate c : modes.values()) result.append(' ').append(c.row());
            check(result.length() < 64000, "Catalog too large, select fewer sources");
            return result.toString();
        }
    }

    private static final class Source extends SimpleJavaFileObject {
        final String text;
        Source(int index, String text) {
            super(URI.create("string:///Unit" + index + ".java"), Kind.SOURCE);
            this.text = text;
        }
        @Override public CharSequence getCharContent(boolean ignored) { return text; }
    }

    Snapshot scan() throws Exception {
        var hash = MessageDigest.getInstance("SHA-256");
        var files = new TreeSet<Path>();
        int visited = 0;
        for (Path root : roots) {
            try (Stream<Path> stream = Files.walk(root, 32)) {
                var iterator = stream.iterator();
                while (iterator.hasNext()) {
                    Path file = iterator.next();
                    check(++visited <= 4096, "Too many paths, narrow the source root");
                    check(!Files.isSymbolicLink(file), "Symlinks are not supported in a trusted root");
                    if (file.toString().endsWith(".java") && Files.isRegularFile(file)) files.add(file);
                    check(files.size() <= 512, "Limit project to 512 Java files");
                }
            }
        }
        check(!files.isEmpty(), "No Java sources");
        List<Path> paths = List.copyOf(files);
        var input = new ArrayList<Source>();
        int bytes = 0;
        for (Path path : paths) {
            check(path.toRealPath().equals(path), "Source path changed");
            byte[] content;
            try (var in = Files.newInputStream(path, LinkOption.NOFOLLOW_LINKS)) {
                content = in.readNBytes(262145);
            }
            bytes += content.length;
            check(content.length <= 262144 && bytes <= 8 * 1024 * 1024, "Source size limit exceeded");
            hash.update(path.toString().getBytes(UTF_8));
            hash.update((byte) 0);
            hash.update(MessageDigest.getInstance("SHA-256").digest(content));
            input.add(new Source(input.size(), UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(content)).toString()));
        }

        Map<String, String> sources = new LinkedHashMap<>();
        Map<String, Candidate> modes = new TreeMap<>();
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        var diagnostics = new DiagnosticCollector<JavaFileObject>();
        try (var manager = compiler.getStandardFileManager(diagnostics, Locale.ROOT, UTF_8)) {
            var parser = (JavacTask) compiler.getTask(null, manager, diagnostics,
                    List.of("-proc:none"), null, input);
            for (CompilationUnitTree unit : parser.parse()) {
                String pkg = unit.getPackageName() == null ? "" : unit.getPackageName().toString();
                check(pkg.isEmpty() || (pkg.length() <= 128 && pkg.matches(Protocol.PROGRAM)), "Invalid package");
                String key = unit.getSourceFile().getName();
                int index = Integer.parseInt(key.substring("/Unit".length(), key.length() - 5));
                String base = paths.get(index).getFileName().toString();
                check(base.matches("[a-zA-Z_$][a-zA-Z_$0-9-]*\\.java"), "Unsupported source filename");
                String file = (pkg.isEmpty() ? "" : pkg.replace('.', '/') + "/") + base;
                check(sources.putIfAbsent(file, input.get(index).text) == null, "Duplicate source " + file);
                for (Tree declaration : unit.getTypeDecls()) {
                    if (!(declaration instanceof ClassTree type)) continue;
                    Candidate c = inspect(type, unit, pkg, file);
                    if (c != null) check(modes.putIfAbsent(c.name, c) == null, "Duplicate OpMode " + c.name);
                }
            }
        }
        return new Snapshot(HexFormat.of().formatHex(hash.digest()), sources, modes);
    }

    private static String simple(String path) { return path.substring(path.lastIndexOf('.') + 1); }

    private static Candidate inspect(ClassTree type, CompilationUnitTree unit, String pkg, String file) {
        String annotation = null, label = type.getSimpleName().toString(), group = "";
        boolean disabled = false;
        for (AnnotationTree a : type.getModifiers().getAnnotations()) {
            String tag = simple(a.getAnnotationType().toString());
            if (tag.equals("Disabled")) disabled = true;
            if (!tag.equals("TeleOp") && !tag.equals("Autonomous")) continue;
            if (annotation != null) disabled = true;
            annotation = tag;
            for (var arg : a.getArguments()) {
                if (arg instanceof AssignmentTree pair && pair.getExpression() instanceof LiteralTree lit) {
                    if (pair.getVariable().toString().equals("name")) label = String.valueOf(lit.getValue());
                    if (pair.getVariable().toString().equals("group")) group = String.valueOf(lit.getValue());
                }
            }
        }
        if (annotation == null) return null;
        var flags = type.getModifiers().getFlags();
        disabled |= !flags.contains(Modifier.PUBLIC) || flags.contains(Modifier.ABSTRACT);
        String name = (pkg.isEmpty() ? "" : pkg + ".") + type.getSimpleName();
        check(name.length() <= 128 && name.matches(Protocol.PROGRAM), "Unsupported class name");
        String kind = switch (simple(String.valueOf(type.getExtendsClause()))) {
            case "LinearOpMode" -> "linear";
            case "OpMode" -> "iterative";
            default -> "unknown";
        };
        List<String> devices = new ArrayList<>();
        Set<String> notes = new LinkedHashSet<>();
        for (ImportTree imp : unit.getImports()) {
            String path = imp.getQualifiedIdentifier().toString();
            if (path.startsWith("android.") || path.startsWith("androidx.")) notes.add("Android: " + path);
            if (path.startsWith("com.pedropathing.ftc.") || path.startsWith("com.acmerobotics.roadrunner."))
                notes.add("Unsupported robotics library: " + path);
        }
        new TreeScanner<Void, Void>() {
            @Override public Void visitMethodInvocation(MethodInvocationTree call, Void ignored) {
                var args = call.getArguments();
                if (call.getMethodSelect().toString().endsWith("hardwareMap.get") && args.size() == 2) {
                    String type = simple(args.get(0).toString().replace(".class", ""));
                    if (args.get(1) instanceof LiteralTree lit && lit.getValue() instanceof String key
                            && key.matches("[a-zA-Z][\\w.-]{0,31}") && type.matches("\\w+"))
                        devices.add(type + ":" + key);
                    else notes.add("Dynamic hardware lookup at initialization");
                }
                return super.visitMethodInvocation(call, ignored);
            }
        }.scan(type, null);
        return new Candidate(name, kind, annotation, disabled, label, group, devices, String.join("\n", notes), file);
    }
}
