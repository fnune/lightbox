import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp, { type Sharp } from "sharp";

const run = promisify(execFile);

interface Palette {
  sky: string;
  hills: [string, string];
  ground: string;
}

const morning: Palette = {
  sky: "#7fb2e5",
  hills: ["#5b6b52", "#46553f"],
  ground: "#3d4a2c",
};
const dusk: Palette = {
  sky: "#e59a6f",
  hills: ["#5a3d52", "#3f2a46"],
  ground: "#2c2236",
};
const coast: Palette = {
  sky: "#a9d3e8",
  hills: ["#c9b98f", "#a89567"],
  ground: "#2f6f8f",
};

function scene(palette: Palette, shift: number) {
  const posts = Array.from(
    { length: 40 },
    (_, index) =>
      `<rect x="${(index * 41 + shift) % 1600}" y="${760 + (index % 5) * 50}" width="8" height="${60 + (index % 3) * 20}" fill="#151a10"/>`,
  ).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1067">
    <rect width="1600" height="1067" fill="${palette.sky}"/>
    <polygon points="${shift},700 ${400 + shift},380 ${800 + shift},700" fill="${palette.hills[0]}"/>
    <polygon points="${500 + shift},700 ${1000 + shift},300 ${1500 + shift},700" fill="${palette.hills[1]}"/>
    <rect y="700" width="1600" height="367" fill="${palette.ground}"/>
    ${posts}
    <circle cx="480" cy="213" r="14" fill="#000" fill-opacity="0.18"/>
    <text x="${120 + shift}" y="1000" font-size="64" font-family="sans-serif" fill="#f4f1e8">LIGHTBOX TEST 0123456789</text>
  </svg>`;
  return sharp(Buffer.from(svg));
}

function shake(length: number) {
  const zeros = Array.from({ length }, () => 0);
  const row = Array.from({ length }, () => 1 / length);
  return { width: length, height: 3, kernel: [...zeros, ...row, ...zeros] };
}

async function grain(image: Sharp, amount: number): Promise<Buffer> {
  const { data, info } = await image
    .raw()
    .toBuffer({ resolveWithObject: true });
  let seed = 42;
  for (let index = 0; index < data.length; index += 1) {
    seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
    const offset = (seed / 2 ** 31 - 0.5) * 2 * amount;
    data[index] = Math.max(0, Math.min(255, (data[index] ?? 0) + offset));
  }
  return sharp(data, { raw: info }).jpeg({ quality: 92 }).toBuffer();
}

const jpeg = (image: Sharp) => image.jpeg({ quality: 92 }).toBuffer();

export const frames: {
  name: string;
  taken: string;
  place?: [latitude: number, longitude: number];
  make: () => Promise<Buffer>;
}[] = [
  {
    name: "DSCF0001",
    taken: "2027:01:03 10:00:00",
    make: () => jpeg(scene(morning, 0)),
  },
  {
    name: "DSCF0002",
    taken: "2027:01:03 10:00:00",
    make: () => jpeg(scene(morning, 6).blur(4)),
  },
  {
    name: "DSCF0003",
    taken: "2027:01:03 10:00:01",
    make: () => jpeg(scene(morning, 12).convolve(shake(25))),
  },
  {
    name: "DSCF0004",
    taken: "2027:01:03 10:00:02",
    make: async () => grain(scene(morning, 18), 40),
  },
  {
    name: "DSCF0005",
    taken: "2027:01:03 11:30:00",
    make: () => jpeg(scene(dusk, 0)),
  },
  {
    name: "DSCF0006",
    taken: "2027:01:03 11:30:01",
    make: () => jpeg(scene(dusk, 4)),
  },
  {
    name: "DSCF0007",
    taken: "2027:01:03 11:30:02",
    make: () => jpeg(scene(dusk, 8).linear(1.8, 40)),
  },
  {
    name: "DSCF0008",
    taken: "2027:01:03 15:00:00",
    place: [38.7804, -9.4989],
    make: () => jpeg(scene(coast, 0)),
  },
];

export async function writeCard(card: string): Promise<void> {
  const folder = join(card, "DCIM", "100_TEST");
  await mkdir(folder, { recursive: true });
  for (const frame of frames) {
    const path = join(folder, `${frame.name}.JPG`);
    await sharp(await frame.make()).toFile(path);
    await run("exiftool", [
      "-quiet",
      "-overwrite_original",
      `-DateTimeOriginal=${frame.taken}`,
      "-Make=TEST",
      "-Model=Synthetic",
      "-FNumber=2.8",
      "-ExposureTime=1/250",
      "-ISO=400",
      "-FocalLength=23",
      "-LensModel=TEST 23mm F2",
      ...(frame.place
        ? [
            `-GPSLatitude=${frame.place[0]}`,
            `-GPSLatitudeRef=${frame.place[0] < 0 ? "S" : "N"}`,
            `-GPSLongitude=${Math.abs(frame.place[1])}`,
            `-GPSLongitudeRef=${frame.place[1] < 0 ? "W" : "E"}`,
          ]
        : []),
      path,
    ]);
  }
  await run("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc=size=320x240:rate=10",
    "-t",
    "2",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-metadata",
    "creation_time=2027-01-03T12:00:00Z",
    join(folder, "DSCF0009.MOV"),
  ]);
}
