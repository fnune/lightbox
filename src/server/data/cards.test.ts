import { describe, expect, it } from "vitest";
import { diskMountPoints } from "./cards.js";

const mountinfo = [
  "69 1 254:0 / / rw,relatime shared:1 - ext4 /dev/mapper/root rw",
  "22 69 0:21 / /proc rw,nosuid shared:12 - proc proc rw",
  "40 69 0:38 / /mnt/nas rw,relatime - nfs4 nas:/photos rw",
  "25 72 8:1 / /run/media/fausto/disk rw,nosuid,nodev,relatime shared:358 - exfat /dev/sda1 rw,uid=1000",
  "26 72 8:17 / /media/fausto/X-T5\\040card rw,relatime - vfat /dev/sdb1 rw",
  "",
].join("\n");

describe("diskMountPoints", () => {
  it("finds cards wherever they are mounted", () => {
    expect(diskMountPoints(mountinfo)).toContain("/run/media/fausto/disk");
  });

  it("decodes spaces in mount points", () => {
    expect(diskMountPoints(mountinfo)).toContain("/media/fausto/X-T5 card");
  });

  it("skips network and virtual file systems, which may be slow to read", () => {
    expect(diskMountPoints(mountinfo)).toEqual([
      "/",
      "/run/media/fausto/disk",
      "/media/fausto/X-T5 card",
    ]);
  });
});
