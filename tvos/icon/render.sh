#!/bin/sh
# Bygger tvOS-ikonerna i Assets.xcassets från SVG:erna här. Kräver ImageMagick.
set -e
cd "$(dirname "$0")"
A=../Mormorshus/Assets.xcassets/"App Icon & Top Shelf Image.brandassets"
rm -rf "$A"; mkdir -p "$A"
png() { magick -background none -density 300 "$1" -resize "$2!" "$3"; }
json() { cat > "$1/Contents.json"; }

json "$A" <<J
{ "assets" : [
  { "filename" : "App Icon.imagestack", "idiom" : "tv", "role" : "primary-app-icon", "size" : "400x240" },
  { "filename" : "App Icon - App Store.imagestack", "idiom" : "tv", "role" : "primary-app-icon", "size" : "1280x768" },
  { "filename" : "Top Shelf Image Wide.imageset", "idiom" : "tv", "role" : "top-shelf-image-wide", "size" : "2320x720" },
  { "filename" : "Top Shelf Image.imageset", "idiom" : "tv", "role" : "top-shelf-image", "size" : "1920x720" }
], "info" : { "author" : "xcode", "version" : 1 } }
J

stack() { # namn bredd höjd skalor...
  S="$A/$1.imagestack"; w=$2; h=$3; shift 3
  mkdir -p "$S"
  json "$S" <<J
{ "layers" : [ { "filename" : "Front.imagestacklayer" }, { "filename" : "Back.imagestacklayer" } ], "info" : { "author" : "xcode", "version" : 1 } }
J
  for layer in Front Back; do
    L="$S/$layer.imagestacklayer"; mkdir -p "$L/Content.imageset"
    echo '{ "info" : { "author" : "xcode", "version" : 1 } }' > "$L/Contents.json"
    src=$(echo $layer | tr '[:upper:]' '[:lower:]').svg
    entries=""
    for x in "$@"; do
      f="$layer@${x}x.png"; png $src "$((w*x))x$((h*x))" "$L/Content.imageset/$f"
      entries="$entries${entries:+,} { \"filename\" : \"$f\", \"idiom\" : \"tv\", \"scale\" : \"${x}x\" }"
    done
    echo "{ \"images\" : [ $entries ], \"info\" : { \"author\" : \"xcode\", \"version\" : 1 } }" > "$L/Content.imageset/Contents.json"
  done
}
stack "App Icon" 400 240 1 2
stack "App Icon - App Store" 1280 768 1

shelf() { # namn bredd
  I="$A/$1.imageset"; mkdir -p "$I"
  for x in 1 2; do
    magick -density 300 topshelf.svg -resize "$((2320*x))x$((720*x))!" -gravity center -crop "$(($2*x))x$((720*x))+0+0" +repage -alpha off "$I/shelf@${x}x.png"
  done
  echo "{ \"images\" : [ { \"filename\" : \"shelf@1x.png\", \"idiom\" : \"tv\", \"scale\" : \"1x\" }, { \"filename\" : \"shelf@2x.png\", \"idiom\" : \"tv\", \"scale\" : \"2x\" } ], \"info\" : { \"author\" : \"xcode\", \"version\" : 1 } }" > "$I/Contents.json"
}
shelf "Top Shelf Image Wide" 2320
shelf "Top Shelf Image" 1920
# Bakre lagret får inte ha genomskinlighet.
find "$A" -path '*Back.imagestacklayer*' -name '*.png' -exec magick {} -alpha off {} \;
echo klart
