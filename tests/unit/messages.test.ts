// The short messages that confirm a step (src/lib/messages.ts): what a page can pick up from the page before it, and
// how a message reaches whoever shows it. Showing it is tested in tests/e2e/messages.spec.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearMessage, currentMessage, LEFT, leftMessage, say, watchMessages } from "@/lib/messages";

describe("a message left for the next page", () => {
  it.each(Object.entries(LEFT))("%s is found among the other cookies", (name, text) => {
    expect(leftMessage(`message=${name}`)).toBe(text);
    expect(leftMessage(`other=1; message=${name}; more=2`)).toBe(text);
  });

  it("is only ever one of the known ones: nobody can put words of their own on the page", () => {
    for (const cookies of [
      "",
      "other=posted",
      "mymessage=posted",
      "message=",
      "message=Send%20me%20money",
      "message=constructor",
      "message=__proto__",
    ]) {
      expect(leftMessage(cookies), cookies).toBeNull();
    }
  });
});

describe("a message on the same page", () => {
  afterEach(clearMessage);

  it("is told to whoever watches, until they stop", () => {
    const watcher = vi.fn();
    const stop = watchMessages(watcher);
    say("Drive approved.");
    expect(currentMessage()?.text).toBe("Drive approved.");
    clearMessage();
    expect(currentMessage()).toBeNull();
    expect(watcher).toHaveBeenCalledTimes(2);
    stop();
    say("Drive closed.");
    expect(watcher).toHaveBeenCalledTimes(2);
  });

  it("counts as a new one even if it says the same again", () => {
    say("Offer made.");
    const first = currentMessage();
    say("Offer made.");
    expect(currentMessage()?.id).not.toBe(first?.id);
  });
});
