#!/bin/zsh
# Makes the WAV files small enough for the web. tools/sound/pack.sh WAVS_OF_MUSIC WAVS_OF_SOUNDS   (needs macOS: afconvert)
set -e; cd "${0:h}/../.."; M=$1; F=$2; mkdir -p audio/music audio/sfx; rm -f audio/sfx/*.m4a(N)
for f in $M/*.wav; do afconvert -f m4af -d aac -b $([[ $f == */battle* || $f == */sack* || $f == */home* ]] && echo 112000 || echo 96000) -q 127 "$f" "audio/music/${f:t:r}.m4a"; done
for f in $F/*.wav; do case ${f:t} in cry*|roar*|din*) afconvert -f m4af -d aac -b 80000 -q 127 "$f" "audio/sfx/${f:t:r}.m4a";; *) afconvert -f m4af -d aac -c 1 --mix -b 72000 -q 127 "$f" "audio/sfx/${f:t:r}.m4a";; esac; done
python3 - <<'P'
import glob,re,collections
c=collections.Counter(re.match(r'(.*?)\d+\.m4a',f.split('/')[-1]).group(1) for f in glob.glob('audio/sfx/*.m4a'))
p='js/ui/samples.js'; s=open(p).read(); s=re.sub(r'export const TAKES = \{.*?\};','export const TAKES = { '+', '.join(f'{k}: {v}' for k,v in sorted(c.items()))+' };',s,count=1); open(p,'w').write(s); print(sum(c.values()),'sounds')
P
du -sh audio/music audio/sfx
