package twin.link;

import static java.nio.charset.StandardCharsets.US_ASCII;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

public final class Server {
    private static final Set<String> ORIGINS = Set.of(
            "http://127.0.0.1:5173", "http://localhost:5173", "http://127.0.0.1:4178");
    private final String token = HexFormat.of().formatHex(new SecureRandom().generateSeed(32));
    private final Supervisor supervisor;

    private Server(Program program, Project project) {
        supervisor = new Supervisor(program, project);
    }

    private static void send(HttpExchange exchange, int code, String text) throws IOException {
        byte[] bytes = text.getBytes(US_ASCII);
        exchange.getResponseHeaders().set("Content-Type", "text/plain");
        exchange.getResponseHeaders().set("Cache-Control", "no-store");
        exchange.sendResponseHeaders(code, bytes.length);
        exchange.getResponseBody().write(bytes);
    }

    private void handle(HttpExchange exchange) throws IOException {
        try (exchange) {
            var headers = exchange.getRequestHeaders();
            String host = "127.0.0.1:" + exchange.getLocalAddress().getPort();
            String origin = headers.getFirst("Origin");
            if (!host.equals(headers.getFirst("Host")) || !exchange.getRequestURI().toString().equals("/link")
                    || (origin != null && (headers.get("Origin").size() != 1 || !ORIGINS.contains(origin)))) {
                send(exchange, 403, "Invalid host, origin or endpoint");
                return;
            }
            if (origin != null) {
                var response = exchange.getResponseHeaders();
                response.set("Access-Control-Allow-Origin", origin);
                response.set("Vary", "Origin");
                if (exchange.getRequestMethod().equals("OPTIONS")) {
                    response.set("Access-Control-Allow-Methods", "POST");
                    response.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
                    response.set("Access-Control-Max-Age", "600");
                    exchange.sendResponseHeaders(204, -1);
                    return;
                }
            }
            String auth = headers.getFirst("Authorization");
            if (!exchange.getRequestMethod().equals("POST") || auth == null
                    || headers.get("Authorization").size() != 1
                    || !MessageDigest.isEqual(("Bearer " + token).getBytes(US_ASCII), auth.getBytes(US_ASCII))) {
                send(exchange, 401, "Check the Link token");
                return;
            }
            byte[] body = exchange.getRequestBody().readNBytes(supervisor.requestLimit() + 1);
            try {
                String result = supervisor.handle(new String(body, US_ASCII));
                send(exchange, 200, result);
            } catch (IllegalArgumentException invalid) {
                send(exchange, 400, invalid.getMessage());
            }
        }
    }

    public static void main(String[] args) throws Exception {
        boolean projects = args.length > 1 && args[0].equals("--trust-project");
        Protocol.check(projects || args.length == 3 && args[0].equals("--trust"),
                "Expected --trust FILE.java CLASS or --trust-project PATH...");
        Program program = projects ? null : Program.compile(Path.of(args[1]), args[2]);
        Server link = new Server(program, projects ? new Project(args) : null);
        System.setProperty("sun.net.httpserver.maxReqTime", "5");
        System.setProperty("sun.net.httpserver.maxRspTime", projects ? "25" : "5");
        System.setProperty("jdk.httpserver.maxConnections", "16");
        System.setProperty("sun.net.httpserver.nodelay", "true");
        int port = Integer.parseInt(System.getenv().getOrDefault("TWIN_LINK_PORT", "10100"));
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            link.supervisor.close();
            try {
                if (program != null) program.close();
            } catch (IOException error) {
                System.err.println(error.getMessage());
            }
        }));
        var http = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 8);
        http.createContext("/link", link::handle);
        http.setExecutor(Executors.newFixedThreadPool(4));
        Executors.newSingleThreadScheduledExecutor().scheduleAtFixedRate(
                link.supervisor::expire, 250, 250, TimeUnit.MILLISECONDS);
        http.start();
        System.out.println("TWIN Link " + link.supervisor.version() + " · " + (projects ? "project" : program.name())
                + " · http://127.0.0.1:" + http.getAddress().getPort() + "/link");
        System.out.println("Token: " + link.token);
    }
}
