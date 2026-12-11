import sys
from PIL import Image, ImageFilter
w,dl,out=sys.argv[1:4]
atlas=Image.new('RGBA',(1024,1024),(0,0,0,0))
atlas.paste(Image.open(w+'/tree.png').convert('RGBA'),(0,0))
atlas.paste(Image.open(w+'/branch_a.png').convert('RGBA'),(512,0))
atlas.paste(Image.open(w+'/branch_b.png').convert('RGBA'),(512,512))
# bleed the needle colour into the see-through pixels, or distant mipmaps get dark outlines
small=atlas.convert('RGBa').resize((64,64),Image.BOX).convert('RGBA')
bg=Image.new('RGB',(64,64),(125,138,125)); bg.paste(small.convert('RGB'),mask=small.getchannel('A').point(lambda a:255 if a>8 else 0))
bg=bg.resize((1024,1024),Image.BILINEAR).convert('RGBA')
mixed=Image.alpha_composite(bg,atlas).convert('RGB')
a=atlas.getchannel('A').point(lambda v:min(255,int(v*1.7)))  # thin needles must survive the distant mipmaps
final=Image.merge('RGBA',(*mixed.split(),a))
final.save(out+'/fir_atlas.webp',quality=88,alpha_quality=90,exact=True,method=6)
Image.open(dl+'/textures/fir_sapling_medium_branches_diff_1k.jpg').convert('RGB').resize((512,512)).save(out+'/fir_bark.jpg',quality=85)
prev=Image.new('RGB',(1024,1024),(150,185,220)); prev.paste(final,mask=a); prev.save(w+'/atlas_preview.jpg')
