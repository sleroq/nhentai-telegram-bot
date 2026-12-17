{
  description = "Telegram gallery bot";
  inputs.nixpkgs.url = "https://channels.nixos.org/nixpkgs-unstable/nixexprs.tar.xz";

  outputs =
    { nixpkgs, ... }:
    let
      pkgs = nixpkgs.legacyPackages.x86_64-linux;
      manifest = builtins.fromJSON (builtins.readFile ./package.json);
      modules =
        pkgs.runCommand "gallery-bot-dependencies"
          {
            nativeBuildInputs = [ pkgs.bun ];
            outputHashMode = "recursive";
            outputHash = "sha256-FlHh5Szj1fVUM5NUAe2vivTTrHcOUbOJW1Isa4uaWqU=";
            SSL_CERT_FILE = "${pkgs.cacert}/etc/ssl/certs/ca-bundle.crt";
          }
          ''
            export HOME="$TMPDIR"
            cp ${./package.json} package.json
            cp ${./bun.lock} bun.lock
            bun install --production --ignore-scripts --backend=copyfile --frozen-lockfile
            mv node_modules "$out"
          '';
    in
    {
      packages.x86_64-linux.default =
        pkgs.runCommand "${manifest.name}-${manifest.version}"
          {
            nativeBuildInputs = [ pkgs.makeWrapper ];
          }
          ''
            mkdir -p "$out/app" "$out/bin"
            cp -R ${./src} "$out/app/src"
            cp ${./config.ts} "$out/app/config.ts"
            cp ${./package.json} "$out/app/package.json"
            ln -s ${modules} "$out/app/node_modules"
            makeWrapper ${pkgs.bun}/bin/bun "$out/bin/nhentai-bot" \
              --add-flags "$out/app/src/server.ts"
          '';
    };
}
