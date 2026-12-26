import { quietRobotNative } from "./quietrobot-native.ts";
import { sdkDriver } from "./sdk.ts";
import { regionField, required, shape, type ProviderDefinition } from "./types.ts";

/**
 * Quiet Robot (quietrobot.ai/sandboxes). Sleep is a pause that keeps memory, so T3 is still running after a wake. After
 * about a day asleep (an hour on the free plan) only the home folder is kept, which holds what is in /workspace, and T3 starts again.
 */
export const quietRobotProvider: ProviderDefinition = {
  id: "quietrobot",
  label: "Quiet Robot",
  website: "https://www.quietrobot.ai/sandboxes",
  fields: [
    { key: "apiKey", label: "API key", kind: "secret", required: true, placeholder: "qr_live_..." },
    regionField([
      { value: "", label: "North America (default)" },
      { value: "us-virginia", label: "US, Virginia" },
      { value: "eu-frankfurt", label: "Europe, Frankfurt" },
    ]),
  ],
  // Not the whole disk: packages and other changes outside the home folder can be gone after a long sleep.
  features: { sleep: "pause", keepsDisk: false, keepsMemory: true, limitsInternet: true },
  sizes: [shape(1, 2, { diskGb: 8 }), shape(2, 4, { diskGb: 8 }), shape(4, 8, { diskGb: 8 }), shape(8, 16, { diskGb: 8 })],
  defaultSize: "4x8",
  open(config) {
    required(config, "apiKey", "Quiet Robot API key");
    // VMs already awake read the key saved now (as Agent37 does): they use a new key, and stop once it is removed.
    const provider = quietRobotNative(() => required({ values: config.latest?.() ?? config.values }, "apiKey", "Quiet Robot API key"), { region: config.values.region });
    const base = sdkDriver({ id: "quietrobot", provider, sleep: "pause", reachableHosts: provider.hosts });
    return {
      ...base,
      verify: provider.verify,
      async wake(vm) {
        const box = await base.wake(vm);
        // A woken VM only has the time it had left when it was paused.
        await provider.extend(box.id);
        return box;
      },
      async keepAlive(box) {
        await provider.extend(box.id);
      },
    };
  },
};
