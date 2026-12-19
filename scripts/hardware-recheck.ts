import os from "node:os";
import { statfs } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

async function main() {
  let freeDisk = 0;
  try {
    const disk = await statfs("C:/");
    freeDisk = Number(disk.bavail) * Number(disk.bsize);
  } catch {
    freeDisk = 0;
  }
  let nvidia = false;
  try {
    await exec("nvidia-smi", ["--query-gpu=name", "--format=csv,noheader"], { windowsHide: true });
    nvidia = true;
  } catch {
    nvidia = false;
  }
  console.log(
    JSON.stringify(
      {
        cpu: os.cpus()[0]?.model,
        ramGb: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
        freeRamGb: Math.round((os.freemem() / 1024 ** 3) * 10) / 10,
        freeDiskCGb: Math.round((freeDisk / 1024 ** 3) * 10) / 10,
        gpuNote: "Intel Iris Xe integrated (no discrete NVIDIA unless nvidia-smi succeeds)",
        nvidiaSmi: nvidia,
        platform: os.platform(),
      },
      null,
      2,
    ),
  );
}

void main();