{
  runCommand,
  patchelf,
  removeReferencesTo,
  mesa,
}:

runCommand "lightbox-graphics-drivers-${mesa.version}"
  {
    nativeBuildInputs = [
      patchelf
      removeReferencesTo
    ];
    disallowedReferences = [ mesa ];
  }
  ''
    mkdir -p $out/lib/gbm $out/share/glvnd/egl_vendor.d
    cp -r ${mesa}/share/drirc.d $out/share/
    cp -L ${mesa}/lib/libgallium-*.so ${mesa}/lib/libEGL_mesa.so.0 $out/lib/
    cp -L ${mesa}/lib/gbm/dri_gbm.so $out/lib/gbm/
    llvm=$(patchelf --print-rpath $out/lib/libgallium-*.so | tr : '\n' | grep -- '-llvm-')
    cp -L $llvm/libLLVM.so.* $out/lib/
    chmod u+w $out/lib/*.so* $out/lib/gbm/*.so
    for library in $out/lib/*.so* $out/lib/gbm/*.so; do
      rpath=$(patchelf --print-rpath "$library" | tr : '\n' | grep --invert-match --fixed-strings --regexp="$llvm" --regexp=${mesa} | paste --serial --delimiters=:)
      patchelf --set-rpath "$out/lib''${rpath:+:$rpath}" "$library"
      remove-references-to -t ${mesa} "$library"
    done
    cat > $out/share/glvnd/egl_vendor.d/50_mesa.json <<JSON
    {
      "file_format_version": "1.0.0",
      "ICD": { "library_path": "$out/lib/libEGL_mesa.so.0" }
    }
    JSON
  ''
