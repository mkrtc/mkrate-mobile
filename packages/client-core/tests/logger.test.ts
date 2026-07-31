import { describe, expect, test } from "bun:test";
import { BridgeClientCore, ClosedMetadataLogger, assertClientLogRecord } from "../src/index.js";
import { FakeScheduler, FakeTransportFactory, SequenceIds, TestReplica, TestVault, flush } from "./support/fakes.js";

describe("closed metadata logger", () => {
  test("rejects fields outside the closed schema and never forwards raw frame canaries", async () => {
    const output: string[] = [];
    const logger = new ClosedMetadataLogger((level, record) => output.push(JSON.stringify({ level, record })));
    expect(() => assertClientLogRecord({ event: "frame.rejected", frameType: "x", reason: "parse", connectionEpoch: 1, payload: "LOGGER-CANARY" })).toThrow();
    expect(() => assertClientLogRecord({ event: "frame.rejected", frameType: "SECRET-CANARY", reason: "parse", connectionEpoch: 1 })).toThrow();
    expect(() => assertClientLogRecord({ event: "connection.opened", connectionEpoch: Number.NaN })).toThrow();

    const transport = new FakeTransportFactory();
    const core = new BridgeClientCore({
      transportFactory: transport,
      vault: new TestVault(),
      replica: new TestReplica(),
      scheduler: new FakeScheduler(),
      ids: new SequenceIds(),
      logger,
    });
    const connect = core.connect("wss://bridge.example.test").catch(() => undefined);
    await flush();
    transport.current.raw('{"type":"LOGGER-CANARY","bindingToken":"SECRET-CANARY"}');
    await core.settled();
    core.close();
    await connect;

    const serialized = output.join("\n");
    expect(serialized).not.toContain("LOGGER-CANARY");
    expect(serialized).not.toContain("SECRET-CANARY");
    expect(serialized).not.toContain("bindingToken");
  });
});
