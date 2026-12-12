{
  lib,
  stdenv,
  nodejs_22,
  pnpm,
  fetchPnpmDeps,
  pnpmConfigHook,
  makeWrapper,
  makeDesktopItem,
  copyDesktopItems,
  exiftool,
  ffmpeg-headless,
  libraw,
}:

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
    hash = "sha256-NXc4qHQnkpv/ECdnTefkBfdjr0rxWGPF2APl28h4sek=";
  };

  nativeBuildInputs = [
    nodejs_22
    pnpm
    pnpmConfigHook
    makeWrapper
    copyDesktopItems
  ];

  desktopItems = [
    (makeDesktopItem {
      name = "lightbox";
      desktopName = "Lightbox";
      comment = "Import, sort and export photos";
      exec = "lightbox --open";
      icon = "camera-photo";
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
    cp -r package.json dist node_modules $app/
    makeWrapper ${lib.getExe nodejs_22} $out/bin/lightbox \
      --prefix PATH : ${
        lib.makeBinPath [
          exiftool
          ffmpeg-headless
          libraw
        ]
      } \
      --add-flags --disable-warning=ExperimentalWarning \
      --add-flags $app/dist/server/server/main.js
    runHook postInstall
  '';

  meta = {
    description = "Import, sort, edit and export camera photos";
    mainProgram = "lightbox";
    platforms = lib.platforms.linux;
  };
})
