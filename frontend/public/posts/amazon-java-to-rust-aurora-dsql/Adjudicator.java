import java.util.*;

public class Adjudicator {
    record Transaction(long startedAt, List<String> writes) {}

    private final Map<String, Long> lastCommit = new HashMap<>();
    private long clock = 0;

    long now() { return clock; }

    /** Returns the commit time, or empty if someone else won the race for a key. */
    OptionalLong tryCommit(Transaction tx) {
        for (String key : tx.writes()) {
            if (lastCommit.getOrDefault(key, 0L) > tx.startedAt()) return OptionalLong.empty();
        }
        clock++;
        for (String key : tx.writes()) lastCommit.put(key, clock);
        return OptionalLong.of(clock);
    }

    public static void main(String[] args) {
        var adjudicator = new Adjudicator();
        long start = adjudicator.now();                                   // both start together
        var asha = new Transaction(start, List.of("seat:12A"));
        var ravi = new Transaction(start, List.of("seat:12A"));
        System.out.println("asha: " + adjudicator.tryCommit(asha));
        System.out.println("ravi: " + adjudicator.tryCommit(ravi));
    }
}
