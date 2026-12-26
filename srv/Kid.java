import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** يشغّل أكواد الطلاب وحدة وحدة، بوقت ومخرج محدودين. */
public class Kid {
    static class Cap extends OutputStream {
        final ByteArrayOutputStream b = new ByteArrayOutputStream(); boolean over;
        public synchronized void write(int c) { if (b.size() < 8000) b.write(c); else { over = true; throw new Full(); } }
    }
    static class Full extends Error { Full() { super(null, null, false, false); } }
    static class CL extends ClassLoader {
        final Map<String, byte[]> m; CL(Map<String, byte[]> m) { super(null); this.m = m; }
        @Override protected Class<?> findClass(String n) throws ClassNotFoundException { byte[] b = m.get(n); if (b == null) throw new ClassNotFoundException(n); return defineClass(n, b, 0, b.length); }
    }
    public static void main(String[] a) throws Exception {
        PrintStream real = System.out; var in = new DataInputStream(new BufferedInputStream(System.in)); int n = in.readInt();
        for (int i = 0; i < n; i++) {
            String main = in.readUTF(); Map<String, byte[]> m = new HashMap<>(); int k = in.readInt();
            for (int j = 0; j < k; j++) { String c = in.readUTF(); m.put(c, in.readNBytes(in.readInt())); }
            Cap cap = new Cap(); String[] st = {""};
            System.setOut(new PrintStream(cap, true, "UTF-8")); System.setErr(new PrintStream(OutputStream.nullOutputStream()));
            System.setIn(new ByteArrayInputStream("abc\npass123\n@ll\n5\n5\n".getBytes()));
            Thread t = new Thread(null, () -> {
                try { CL cl = new CL(m); cl.setDefaultAssertionStatus(true); var c = Class.forName(main, true, cl); var x = c.getDeclaredMethod("main", String[].class); x.setAccessible(true); x.invoke(null, (Object) new String[0]); }
                catch (java.lang.reflect.InvocationTargetException e) { Throwable c = e.getCause(); if (!(c instanceof Full)) { String s; try { s = String.valueOf(c); } catch (Throwable z) { s = c.getClass().getName(); } st[0] = "ex:" + (s.length() > 300 ? s.substring(0, 300) : s); } }
                catch (Throwable e) { st[0] = "ex:" + e; }
            }, "s", 1 << 20);
            t.setDaemon(true); t.start(); t.join(2000); boolean hang = t.isAlive();
            byte[] o; synchronized (cap) { o = cap.b.toByteArray(); }
            var out = new DataOutputStream(new BufferedOutputStream(real)); out.writeUTF(hang ? "time" : cap.over ? "flood" : st[0]); out.writeInt(o.length); out.write(o); out.flush();
            if (hang) Runtime.getRuntime().halt(0);
        }
        Runtime.getRuntime().halt(0);
    }
}
