import com.sun.net.httpserver.*;
import com.sun.source.tree.*;
import com.sun.source.util.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import java.util.zip.*;
import javax.lang.model.element.*;
import javax.tools.*;

/** يقدّم ملفات الموقع، ويفحص أكواد الطلاب: كومبايل، ثم تشغيل محدود في عملية منفصلة. */
public class Srv {
    static final JavaCompiler JC = ToolProvider.getSystemJavaCompiler();
    static final int MAX_JOBS = 60, MAX_SRC = 24_000, MAX_BODY = 700_000, OUT = 8_000;
    static final Semaphore SLOT = new Semaphore(3);
    static final AtomicInteger WAIT = new AtomicInteger();
    static final Map<String, int[]> HITS = new ConcurrentHashMap<>();
    static String JAVA = System.getProperty("java.home") + "/bin/java", CP = System.getProperty("java.class.path");

    record Err(long line, String code, String msg) {}
    static class Res { boolean ok; List<Err> errs = new ArrayList<>(); String out, stop, main; Map<String, byte[]> cls; }

    /* ===== الكومبايل من الذاكرة ===== */
    static class Mem extends ForwardingJavaFileManager<StandardJavaFileManager> {
        final Map<String, ByteArrayOutputStream> o = new LinkedHashMap<>();
        Mem(StandardJavaFileManager m) { super(m); }
        @Override public JavaFileObject getJavaFileForOutput(Location l, String n, JavaFileObject.Kind k, FileObject s) {
            return new SimpleJavaFileObject(URI.create("mem:///" + n.replace('.', '/') + ".class"), k) {
                @Override public OutputStream openOutputStream() { var b = new ByteArrayOutputStream(); o.put(n, b); return b; }
            };
        }
    }
    static final ThreadLocal<StandardJavaFileManager> FM = ThreadLocal.withInitial(() -> JC.getStandardFileManager(null, Locale.ENGLISH, StandardCharsets.UTF_8));

    static Res compile(String src, boolean run) throws IOException {
        Res r = new Res();
        if (src.length() > MAX_SRC) { r.stop = "long"; return r; }
        var dc = new DiagnosticCollector<JavaFileObject>();
        var mem = new Mem(FM.get());
        var unit = new SimpleJavaFileObject(URI.create("mem:///Main__.java"), JavaFileObject.Kind.SOURCE) {
            @Override public CharSequence getCharContent(boolean b) { return src; }
        };
        var t = (JavacTask) JC.getTask(new StringWriter(), mem, dc, List.of("-proc:none", "-nowarn", "-g:none", "-Xmaxerrs", "20", "-cp", "/nonexistent"), null, List.of(unit));
        var units = t.parse();
        t.analyze();
        for (var d : dc.getDiagnostics()) if (d.getKind() == Diagnostic.Kind.ERROR) r.errs.add(new Err(d.getLineNumber(), d.getCode(), d.getMessage(Locale.ENGLISH)));
        if (!r.errs.isEmpty()) return r;
        if (!run) { r.ok = true; return r; }
        for (var u : units) { var g = new Guard(Trees.instance(t)); g.scan(u, null); if (g.bad != null) { r.stop = "deny:" + g.bad; r.ok = true; return r; } r.main = g.t != null ? g.t : g.main; }
        t.generate();
        for (var d : dc.getDiagnostics()) if (d.getKind() == Diagnostic.Kind.ERROR) r.errs.add(new Err(d.getLineNumber(), d.getCode(), d.getMessage(Locale.ENGLISH)));
        r.ok = r.errs.isEmpty();
        r.cls = new LinkedHashMap<>();
        mem.o.forEach((k, v) -> r.cls.put(k, v.toByteArray()));
        if (r.main == null) r.stop = "nomain";
        return r;
    }

    /* ===== المسموح فقط: أي شيء برا القائمة ما يشتغل ===== */
    static final Set<String> FREE = Set.of("java.lang.String", "java.lang.StringBuilder", "java.lang.Math", "java.lang.Integer", "java.lang.Double", "java.lang.Long", "java.lang.Float", "java.lang.Short", "java.lang.Byte",
        "java.lang.Character", "java.lang.Boolean", "java.lang.Number", "java.lang.Comparable", "java.lang.CharSequence", "java.lang.Iterable", "java.lang.Override", "java.lang.SuppressWarnings", "java.lang.Throwable", "java.lang.Exception", "java.lang.Error",
        "java.lang.AutoCloseable", "java.lang.Void", "java.lang.Enum", "java.lang.Record", "java.util.ArrayList", "java.util.List", "java.util.LinkedList", "java.util.Arrays", "java.util.Collections", "java.util.Collection", "java.util.Iterator", "java.util.Stack", "java.util.Vector",
        "java.util.Queue", "java.util.Deque", "java.util.ArrayDeque", "java.util.Map", "java.util.HashMap", "java.util.Set", "java.util.HashSet", "java.util.Objects", "java.util.Comparator", "java.util.Random", "java.io.IOException", "java.io.FileNotFoundException", "java.io.Serializable");
    static final Map<String, Set<String>> PART = Map.of(
        "java.lang.Object", Set.of("<init>", "equals", "hashCode", "toString"),
        "java.lang.System", Set.of("out", "err", "in", "currentTimeMillis", "nanoTime", "arraycopy", "identityHashCode"),
        "java.io.PrintStream", Set.of("print", "println", "printf", "format", "flush"),
        "java.io.InputStream", Set.of(),
        "java.util.Scanner", Set.of("<init>", "next", "nextInt", "nextDouble", "nextLine", "nextBoolean", "hasNext", "hasNextInt", "hasNextLine", "close"));

    static class Guard extends TreePathScanner<Void, Void> {
        final Trees tr; String bad, main, t;
        Guard(Trees tr) { this.tr = tr; }
        @Override public Void visitImport(ImportTree n, Void v) { return null; }
        @Override public Void visitPackage(PackageTree n, Void v) { bad = "package"; return null; }
        @Override public Void visitMethod(MethodTree n, Void v) {
            if (n.getModifiers().getFlags().contains(Modifier.NATIVE)) bad = "native";
            if (n.getName().contentEquals("main") && n.getModifiers().getFlags().contains(Modifier.STATIC) && n.getParameters().size() == 1) {
                var e = tr.getElement(getCurrentPath()); String c = ((TypeElement) e.getEnclosingElement()).getQualifiedName().toString();
                if (c.equals("T__")) t = c; else if (main == null) main = c;
            }
            return super.visitMethod(n, v);
        }
        void see(Tree n) {
            if (bad != null) return;
            Element e = tr.getElement(getCurrentPath());
            if (e == null) return;
            switch (e.getKind()) { case PACKAGE, LOCAL_VARIABLE, PARAMETER, EXCEPTION_PARAMETER, TYPE_PARAMETER, RESOURCE_VARIABLE, BINDING_VARIABLE, MODULE: return; default: }
            if (n instanceof MemberSelectTree m && m.getIdentifier().contentEquals("class")) { bad = ".class"; return; }
            Element c = e; while (c != null && !(c.getKind().isClass() || c.getKind().isInterface())) c = c.getEnclosingElement();
            if (c == null) return;
            String q = ((TypeElement) c).getQualifiedName().toString(), nm = e.getSimpleName().toString();
            if (tr.getTree((TypeElement) c) != null) return;                 // كلاس مكتوب في الكود نفسه
            if ((q.isEmpty() || q.equals("Array")) && nm.equals("length")) return;                  // array.length
            if (FREE.contains(q) || q.startsWith("java.util.function.")) return;
            if (((q.startsWith("java.lang.") && q.indexOf('.', 10) < 0) || (q.startsWith("java.util.") && q.indexOf('.', 10) < 0)) && (q.endsWith("Exception") || q.endsWith("Error"))) return;
            var p = PART.get(q);
            if (p != null && (e == c || p.contains(nm)) && !(q.equals("java.util.Scanner") && nm.equals("<init>") && !e.toString().equals("Scanner(java.io.InputStream)"))) return;
            bad = e == c ? q : q + "." + nm;
        }
        @Override public Void visitIdentifier(IdentifierTree n, Void v) { see(n); return super.visitIdentifier(n, v); }
        @Override public Void visitMemberSelect(MemberSelectTree n, Void v) { see(n); return super.visitMemberSelect(n, v); }
        @Override public Void visitMemberReference(MemberReferenceTree n, Void v) { see(n); return super.visitMemberReference(n, v); }
        @Override public Void visitNewClass(NewClassTree n, Void v) { see(n); return super.visitNewClass(n, v); }
    }

    /* ===== التشغيل في عملية لحالها ===== */
    static void runAll(List<Res> rs) throws Exception {
        List<Res> q = new ArrayList<>(); for (Res r : rs) if (r.ok && r.stop == null && r.cls != null) q.add(r);
        while (!q.isEmpty()) {
            var pb = new ProcessBuilder(JAVA, "-Xmx64m", "-Xss512k", "-XX:MaxMetaspaceSize=40m", "-XX:TieredStopAtLevel=1", "-XX:+UseSerialGC", "-Xshare:auto", "-cp", CP, "Kid");
            pb.environment().clear(); pb.redirectError(ProcessBuilder.Redirect.DISCARD); pb.directory(new File("/tmp"));
            Process p = pb.start(); int done = 0;
            try {
                final List<Res> cur = q;
                Thread w = Thread.ofVirtual().start(() -> { try (var o = new DataOutputStream(new BufferedOutputStream(p.getOutputStream()))) {
                    o.writeInt(cur.size());
                    for (Res r : cur) { o.writeUTF(r.main); o.writeInt(r.cls.size()); for (var e : r.cls.entrySet()) { o.writeUTF(e.getKey()); o.writeInt(e.getValue().length); o.write(e.getValue()); } }
                } catch (IOException x) { } });
                var kill = new Timer(true); kill.schedule(new TimerTask() { public void run() { p.destroyForcibly(); } }, 3000L + 2200L * Math.min(q.size(), 3));
                try (var in = new DataInputStream(new BufferedInputStream(p.getInputStream()))) {
                    for (Res r : q) { String s = in.readUTF(); int n = in.readInt(); if (n > OUT * 4) break; r.out = new String(in.readNBytes(n), StandardCharsets.UTF_8); if (!s.isEmpty()) r.stop = s; done++; if (s.equals("time")) break; }
                } catch (EOFException x) { }
                kill.cancel(); w.join(500);
            } finally { p.destroyForcibly(); }
            if (done == 0) { q.get(0).stop = "crash"; done = 1; }
            q = new ArrayList<>(q.subList(done, q.size()));
        }
    }

    static String js(String s) {
        if (s == null) return "null"; var b = new StringBuilder("\"");
        for (char c : s.toCharArray()) switch (c) { case '"' -> b.append("\\\""); case '\\' -> b.append("\\\\"); case '\n' -> b.append("\\n"); case '\r' -> {} case '\t' -> b.append("\\t"); default -> { if (c < 32 || c == 0x2028 || c == 0x2029) b.append(String.format("\\u%04x", (int) c)); else b.append(c); } }
        return b.append('"').toString();
    }
    static String json(List<Res> rs) {
        var j = new StringJoiner(",", "[", "]");
        for (Res r : rs) { var e = new StringJoiner(",", "[", "]"); for (Err x : r.errs) e.add("{\"l\":" + x.line + ",\"c\":" + js(x.code) + ",\"m\":" + js(x.msg) + "}"); j.add("{\"ok\":" + r.ok + ",\"e\":" + e + ",\"o\":" + js(r.out) + ",\"s\":" + js(r.stop) + "}"); }
        return j.toString();
    }

    /* الطلب: أكواد يفصل بينها U+0001، وأول حرف: r تشغيل، c كومبايل بس */
    static void api(HttpExchange x) throws IOException {
        if (!x.getRequestMethod().equals("POST")) { send(x, 405, "[]"); return; }
        String ip = Optional.ofNullable(x.getRequestHeaders().getFirst("X-Real-IP")).orElse(Optional.ofNullable(x.getRequestHeaders().getFirst("X-Forwarded-For")).orElse("-"));
        int now = (int) (System.currentTimeMillis() / 60000); if (HITS.size() > 5000) HITS.clear();
        int[] h = HITS.compute(ip, (k, v) -> v == null || v[0] != now ? new int[]{now, 1} : new int[]{now, v[1] + 1});
        if (h[1] > 600) { send(x, 429, "[]"); return; }
        byte[] body = x.getRequestBody().readNBytes(MAX_BODY + 1);
        if (body.length > MAX_BODY) { send(x, 413, "[]"); return; }
        String[] p = new String(body, StandardCharsets.UTF_8).split("\u0001");
        if (p.length > MAX_JOBS) { send(x, 413, "[]"); return; }
        if (WAIT.incrementAndGet() > 60) { WAIT.decrementAndGet(); send(x, 503, "[]"); return; }
        boolean got = false;
        try {
            got = SLOT.tryAcquire(12, TimeUnit.SECONDS); if (!got) { send(x, 503, "[]"); return; }
            var dog = new Timer(true); dog.schedule(new TimerTask() { public void run() { System.err.println("compile stuck, restarting"); Runtime.getRuntime().halt(1); } }, 40_000);
            List<Res> rs = new ArrayList<>();
            try { for (String s : p) { if (s.isEmpty()) continue; try { rs.add(compile(s.substring(1), s.charAt(0) == 'r')); } catch (OutOfMemoryError e) { throw e; } catch (Throwable e) { Res r = new Res(); r.stop = "fail"; rs.add(r); } } runAll(rs); } finally { dog.cancel(); }
            send(x, 200, json(rs));
        } catch (Exception e) { System.err.println("api " + e); send(x, 500, "[]"); }
        finally { if (got) SLOT.release(); WAIT.decrementAndGet(); }
    }
    static void send(HttpExchange x, int c, String s) throws IOException {
        byte[] b = s.getBytes(StandardCharsets.UTF_8); var h = x.getResponseHeaders(); h.set("Content-Type", "application/json; charset=utf-8"); h.set("Cache-Control", "no-store"); h.set("X-Content-Type-Options", "nosniff");
        x.sendResponseHeaders(c, b.length); try (var o = x.getResponseBody()) { o.write(b); }
    }

    /* ===== ملفات الموقع (كلها في الذاكرة) ===== */
    record F(byte[] raw, byte[] gz, String type) {}
    static final Map<String, F> FILES = new HashMap<>();
    static final Map<String, String> TYPE = Map.of("html", "text/html; charset=utf-8", "css", "text/css; charset=utf-8", "js", "text/javascript; charset=utf-8", "svg", "image/svg+xml", "png", "image/png", "jpg", "image/jpeg", "woff2", "font/woff2", "pdf", "application/pdf", "docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    static void load(Path root) throws IOException {
        try (var s = Files.walk(root)) { for (Path f : (Iterable<Path>) s.filter(Files::isRegularFile)::iterator) {
            String n = "/" + root.relativize(f).toString().replace('\\', '/'), t = TYPE.get(n.substring(n.lastIndexOf('.') + 1)); if (t == null) continue;
            byte[] b = Files.readAllBytes(f), z = null;
            if (t.startsWith("text") || t.contains("svg")) { var o = new ByteArrayOutputStream(); try (var g = new GZIPOutputStream(o)) { g.write(b); } z = o.toByteArray(); }
            FILES.put(n, new F(b, z, t));
        } }
    }
    static void page(HttpExchange x) throws IOException {
        String p = x.getRequestURI().getPath(), q = x.getRequestURI().getQuery(); if (p.equals("/")) p = "/index.html";
        F f = FILES.get(p); var h = x.getResponseHeaders(); h.set("X-Content-Type-Options", "nosniff"); h.set("Referrer-Policy", "strict-origin-when-cross-origin");
        if (f == null) { byte[] b = "404".getBytes(); x.sendResponseHeaders(404, b.length); try (var o = x.getResponseBody()) { o.write(b); } return; }
        h.set("Content-Type", f.type); h.set("Vary", "Accept-Encoding");
        h.set("Cache-Control", p.startsWith("/f/") || (q != null && q.startsWith("v=")) ? "public, max-age=31536000, immutable" : "no-cache");
        String ae = x.getRequestHeaders().getFirst("Accept-Encoding"); boolean z = f.gz != null && ae != null && ae.contains("gzip"); byte[] b = z ? f.gz : f.raw; if (z) h.set("Content-Encoding", "gzip");
        if (x.getRequestMethod().equals("HEAD")) { x.sendResponseHeaders(200, -1); x.close(); return; }
        x.sendResponseHeaders(200, b.length); try (var o = x.getResponseBody()) { o.write(b); }
    }
    public static void main(String[] a) throws Exception {
        load(Path.of(a.length > 0 ? a[0] : "site"));
        int port = Integer.parseInt(Optional.ofNullable(System.getenv("PORT")).orElse("8080"));
        var s = HttpServer.create(new InetSocketAddress(port), 256);
        s.createContext("/api/java", x -> { try { api(x); } catch (IOException e) { x.close(); } });
        s.createContext("/", x -> { try { page(x); } catch (IOException e) { x.close(); } });
        s.setExecutor(Executors.newFixedThreadPool(48)); s.start();
        runAll(List.of(compile("class T__{public static void main(String[] a){System.out.println(1);}}", true)));   // تسخين
        System.out.println("ready " + port + " files " + FILES.size());
    }
}
