{
  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.11";
    nix-appimage = {
      url = "github:ralismark/nix-appimage";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    {
      self,
      nixpkgs,
      nix-appimage,
      ...
    }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      forAllSystems =
        f:
        nixpkgs.lib.genAttrs systems (
          system:
          f {
            inherit system;
            pkgs = import nixpkgs { inherit system; };
          }
        );
    in
    {
      homeManagerModules.default = import ./nix/home-manager.nix { inherit self; };

      packages = forAllSystems (
        { pkgs, system }:
        let
          lightbox = pkgs.callPackage ./nix/package.nix { };
          nix-appimage-fixed = pkgs.applyPatches {
            name = "nix-appimage";
            src = nix-appimage;
            patches = [
              (pkgs.fetchpatch {
                url = "https://github.com/ralismark/nix-appimage/pull/31/commits/f12d6f13b5d7ec43c0cd2cd35f11c7678b76cb0e.patch";
                hash = "sha256-RCxmZGQ9HfmcDdB+U0u0yEg3H/v0/DtuMP+/WCttbvo=";
              })
            ];
          };
          graphicsDrivers = pkgs.callPackage ./nix/graphics-drivers.nix { };
          apprun = pkgs.pkgsStatic.callPackage "${nix-appimage-fixed}/appruns/userns-chroot" { };
        in
        {
          default = lightbox;
          appimage = nix-appimage.lib.${system}.mkAppImage {
            pname = "lightbox";
            inherit apprun;
            squashfsArgs = [
              "-comp"
              "zstd"
              "-Xcompression-level"
              "19"
            ];
            name = "Lightbox-${lightbox.version}-${pkgs.stdenv.hostPlatform.uname.processor}.AppImage";
            program = pkgs.writeShellScript "lightbox" ''
              export __EGL_VENDOR_LIBRARY_FILENAMES=${graphicsDrivers}/share/glvnd/egl_vendor.d/50_mesa.json
              export GBM_BACKENDS_PATH=${graphicsDrivers}/lib/gbm
              export DRIRC_CONFIGDIR=${graphicsDrivers}/share/drirc.d
              exec ${lightbox}/bin/lightbox-desktop --no-sandbox --ozone-platform-hint=auto "$@"
            '';
          };
        }
      );

      devShells = forAllSystems (
        { pkgs, ... }:
        {
          default = pkgs.mkShell {
            packages = with pkgs; [
              nodejs_26
              electron
              pnpm
              biome
              prek
              just
              git-cliff
              jq
              exiftool
              ffmpeg-headless
              libraw
              playwright-driver.browsers
            ];
            PLAYWRIGHT_BROWSERS_PATH = pkgs.playwright-driver.browsers;
            PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";
            LIGHTBOX_NODE = pkgs.lib.getExe pkgs.nodejs_26;
            shellHook = ''
              if [ -n "''${CI:-}" ]; then
                export FONTCONFIG_FILE=${pkgs.makeFontsConf { fontDirectories = [ pkgs.dejavu_fonts ]; }}
              fi
            '';
          };
        }
      );
    };
}
