{
  lib,
  stdenv,
  nodejs_26,
  pnpm,
  fetchPnpmDeps,
  pnpmConfigHook,
  makeWrapper,
  makeDesktopItem,
  copyDesktopItems,
  exiftool,
  ffmpeg-headless,
  libraw,
  electron-bin,
  callPackage,
  path,
  systemdLibs,
  librsvg,
}:

let
  electronBinaries = "${path}/pkgs/development/tools/electron/binary";
  electronRelease =
    (lib.importJSON "${electronBinaries}/info.json").${lib.versions.major electron-bin.version};
  electron =
    callPackage "${electronBinaries}/generic.nix"
      {
        gtk4 = null;
        pipewire = null;
        speechd-minimal = null;
        systemd = systemdLibs;
      }
      electronRelease.version
      electronRelease.hashes;
in
stdenv.mkDerivation (finalAttrs: {
  pname = "lightbox";
  version = (lib.importJSON ../package.json).version;

  src = lib.fileset.toSource {
    root = ./..;
    fileset = lib.fileset.unions [
      ../package.json
      ../pnpm-lock.yaml
      ../pnpm-workspace.yaml
      ../tsconfig.base.json
      ../tsconfig.server.json
      ../tsconfig.build.json
      ../tsconfig.web.json
      ../vite.config.ts
      ../src
      ../models
    ];
  };

  pnpmDeps = fetchPnpmDeps {
    inherit (finalAttrs) pname version src;
    fetcherVersion = 5;
    hash = "sha256-yeYM5oOWkoLWL2Zt9T6tDuHc//I9YuWIGz/73rSLe8k=";
  };

  nativeBuildInputs = [
    nodejs_26
    pnpm
    pnpmConfigHook
    makeWrapper
    copyDesktopItems
    librsvg
  ];

  desktopItems = [
    (makeDesktopItem {
      name = "lightbox";
      desktopName = "Lightbox";
      comment = "Import, sort and export photos";
      exec = "lightbox-desktop";
      icon = "lightbox";
      startupWMClass = "lightbox";
      categories = [
        "Graphics"
        "Photography"
      ];
    })
  ];

  buildPhase = ''
    runHook preBuild
    pnpm build
    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall
    app=$out/lib/lightbox
    mkdir -p $app
    rm -rf node_modules
    pnpm install --prod --offline --frozen-lockfile --ignore-scripts
    find node_modules/.pnpm/onnxruntime-web@*/node_modules/onnxruntime-web/dist -type f \
      ! -name ort.node.min.js ! -name ort-wasm-simd-threaded.mjs ! -name ort-wasm-simd-threaded.wasm -delete
    cp -r package.json dist node_modules $app/
    makeWrapper ${lib.getExe nodejs_26} $out/bin/lightbox \
      --prefix PATH : ${
        lib.makeBinPath [
          exiftool
          ffmpeg-headless
          libraw
        ]
      } \
      --add-flags --disable-warning=ExperimentalWarning \
      --add-flags $app/dist/server/server/main.js
    makeWrapper ${lib.getExe electron} $out/bin/lightbox-desktop \
      --set LIGHTBOX_NODE ${lib.getExe nodejs_26} \
      --prefix PATH : ${
        lib.makeBinPath [
          exiftool
          ffmpeg-headless
          libraw
        ]
      } \
      --add-flags $app
    icons=$out/share/icons/hicolor
    install -Dm444 src/web/public/lightbox.svg $icons/scalable/apps/lightbox.svg
    for size in 16 22; do
      mkdir -p $icons/''${size}x''${size}/apps
      rsvg-convert --width $size --height $size src/web/public/lightbox-small.svg \
        --output $icons/''${size}x''${size}/apps/lightbox.png
    done
    for size in 24 32 48 64 128 256 512; do
      mkdir -p $icons/''${size}x''${size}/apps
      rsvg-convert --width $size --height $size src/web/public/lightbox.svg \
        --output $icons/''${size}x''${size}/apps/lightbox.png
    done
    runHook postInstall
  '';

  meta = {
    description = "Import, sort, edit and export camera photos";
    mainProgram = "lightbox";
    license = with lib.licenses; [
      mit
      asl20
    ];
    platforms = lib.platforms.linux;
  };
})
