import java.util.Arrays;
import java.util.SplittableRandom;

/** How often does one slow host make the whole request slow? Run: java FanOut.java */
public class FanOut {
    static final int REQUESTS = 200_000;
    static final double PAUSE_CHANCE = 0.01;   // a host is paused for 1% of requests
    static final int NORMAL_MS = 1, PAUSED_MS = 100;

    public static void main(String[] args) {
        System.out.println("hosts  hit a pause   p50     p99");
        for (int hosts : new int[] {1, 10, 40, 100}) {
            var random = new SplittableRandom(42);
            int[] latency = new int[REQUESTS];
            int slow = 0;
            for (int r = 0; r < REQUESTS; r++) {
                int slowest = NORMAL_MS;
                for (int h = 0; h < hosts; h++) {
                    if (random.nextDouble() < PAUSE_CHANCE) slowest = PAUSED_MS;
                }
                latency[r] = slowest;          // we wait for every host, so the slowest one wins
                if (slowest == PAUSED_MS) slow++;
            }
            Arrays.sort(latency);
            System.out.printf("%5d %11.1f%% %4d ms %4d ms%n", hosts, 100.0 * slow / REQUESTS,
                    latency[REQUESTS / 2], latency[(int) (REQUESTS * 0.99)]);
        }
    }
}
