import sys; from PIL import Image
Image.MAX_IMAGE_PIXELS=None
P=os.path.dirname(os.path.abspath(__file__))+'/../../app/public/textures/'; O=sys.argv[1]
def go(d,ext,mode,n):
    o=Image.new(mode,(16368 if 0 else 24*680,12*680))
    for r in range(12):
        for c in range(24): o.paste(Image.open(f'{P}{d}/r{r}c{c}.{ext}').convert(mode).resize((680,680),Image.LANCZOS),(c*680,r*680))
    o.save(f'{O}/{n}.png',compress_level=1)
go('earth','jpg','RGB','earth16'); go('clouds','webp','L','clouds16')
