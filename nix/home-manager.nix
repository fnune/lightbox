{ self }:
{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.programs.lightbox;
  json = pkgs.formats.json { };
in
{
  options.programs.lightbox = {
    enable = lib.mkEnableOption "Lightbox, a desktop app for culling camera photos";

    package = lib.mkOption {
      type = lib.types.package;
      default = self.packages.${pkgs.stdenv.hostPlatform.system}.default;
      defaultText = lib.literalExpression "lightbox.packages.\${system}.default";
      description = "The Lightbox package to install.";
    };

    settings = lib.mkOption {
      type = lib.types.nullOr json.type;
      default = null;
      description = ''
        The contents of `~/.config/lightbox/settings.json`: `copies`, `model`,
        `presets` and `keys`. When set, the file is read-only, and Lightbox
        shows these settings without letting them be changed. API keys stay in
        the desktop keyring, or come from `model.keyCommand`.
      '';
      example = lib.literalExpression ''
        {
          copies = {
            mirror = "/run/media/me/T7/Photos";
            exports = [
              { name = "Web"; folder = "/home/me/Sync/Photos"; longestSide = 2048; quality = 90; }
            ];
          };
          model = {
            type = "anthropic";
            model = "claude-haiku-5-5";
            keyCommand = [ "rbw" "get" "anthropic" ];
          };
          keys = { pick = [ "p" ]; };
        }
      '';
    };
  };

  config = lib.mkIf cfg.enable {
    home.packages = [ cfg.package ];
    xdg.configFile."lightbox/settings.json" = lib.mkIf (cfg.settings != null) {
      source = json.generate "lightbox-settings.json" cfg.settings;
    };
  };
}
