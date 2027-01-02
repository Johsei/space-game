"""The displays of the bridge again, in English and for a battle."""
from PIL import Image,ImageDraw,ImageFont; import math,random
A='assets/'; AM=(255,178,60); DIM=(190,140,70); W_=(255,238,212); RED=(255,104,72); GR=(122,240,160)
F=lambda s,b=0:ImageFont.truetype(A+('b612b.ttf' if b else 'b612r.ttf'),s)
def base(title,right='',col=DIM,rc=None):
    i=Image.new('RGB',(1296,864),(26,17,5)); d=ImageDraw.Draw(i); [d.line((0,y,1296,y),fill=(int(30-y*.018),int(20-y*.014),int(6-y*.004))) for y in range(864)]
    for x,y,a,b in((16,16,1,1),(1280,16,-1,1),(16,846,1,-1),(1280,846,-1,-1)): d.line((x,y,x+48*a,y),fill=rc or col,width=5); d.line((x,y,x,y+48*b),fill=rc or col,width=5)
    d.text((62,50),title,font=F(46,1),fill=col); d.text((1236,50),right,font=F(46,1),fill=rc or col,anchor='ra'); d.line((62,124,1236,124),fill=rc or col,width=4); return i,d
def orbit():
    i,d=base('ORBIT','Jupiter'); d.ellipse((150,190,760,800),outline=AM,width=7)
    for k in range(260): r=285-k; c=k/260; d.ellipse((455-r-c*20,495-r-c*30,455+r-c*20,495+r-c*30),fill=(int(96+110*c),int(62+80*c),int(38+48*c)))
    for y in(400,455,560,610): d.line((200+abs(495-y)//3,y,710-abs(495-y)//3,y+8),fill=(122,80,50),width=16)
    d.ellipse((745,478,779,512),fill=GR)
    for k,(a,b) in enumerate((('Altitude','61 900 km'),('Period','4.1 h'),('Velocity','39.8 km/s'),('Radiation','high'))): d.text((860,180+k*155),a,font=F(40),fill=DIM); d.text((860,226+k*155),b,font=F(54,1),fill=RED if k==3 else W_)
    return i
def contacts():
    i,d=base('CONTACTS','114',rc=RED)
    for k,(a,b,c) in enumerate((('Vesper','battleship · 9.4 km',RED),('Grey Harbour','battleship · 11 km',RED),('Halcyon','cruiser · 8.2 km',RED),('Kite 3','escort · 5.1 km',RED),('Wren','friendly · 0.3 km',GR),('Finch','friendly · 0.4 km',GR),('Morning Line','friendly · 1.9 km',GR))): y=152+k*94; d.rounded_rectangle((48,y,1248,y+80),12,fill=(38,26,11)); d.rectangle((68,y+20,80,y+60),fill=c); d.text((112,y+13),a,font=F(48,1),fill=W_); d.text((1216,y+19),b,font=F(40),fill=DIM,anchor='ra')
    return i
def ship():
    i,d=base('SHIP','Battle stations',rc=RED); P=[(260,270),(370,262),(374,290),(560,292),(590,210),(760,225),(900,285),(1000,296),(1060,300),(1000,306),(880,316),(800,362),(640,362),(560,318),(374,322),(370,350),(260,340)]; d.polygon(P,fill=(30,62,40)); d.line(P+[P[0]],fill=GR,width=5); d.line((374,306,1000,302),fill=GR,width=3)
    def bar(x,y,n,v,k,seg=0,c=AM):
        d.text((x,y),n,font=F(40),fill=DIM); d.text((x+548,y),v,font=F(44,1),fill=W_,anchor='ra')
        if seg: [d.rounded_rectangle((x+j*548/seg,y+62,x+(j+1)*548/seg-10,y+88),6,fill=c if j<k else (44,32,18)) for j in range(seg)]
        else: d.rounded_rectangle((x,y+62,x+548,y+88),8,fill=(44,32,18)); d.rounded_rectangle((x,y+62,x+548*k,y+88),8,fill=c)
    bar(62,460,'Hull','100 %',1); bar(62,580,'Propellant','81 %',.81); bar(62,700,'Crew','6 / 6',6,6); bar(688,460,'Gun heat','34 %',.34,0,RED); bar(688,580,'Missiles','8 + 32',8,8); bar(688,700,'Decoys','5',5,5,(255,150,50)); return i
def helm():
    i,d=base('HERON','Free flight',rc=RED); d.text((62,140),'412',font=F(190,1),fill=W_); d.text((66,360),'m/s',font=F(48,1),fill=AM); d.text((196,362),'closing',font=F(42),fill=DIM); d.text((670,150),'Target',font=F(42),fill=DIM); d.text((670,198),'Vesper',font=F(64,1),fill=W_); d.text((670,290),'9.4 km',font=F(54),fill=AM); d.text((62,450),'Maneuver',font=F(42),fill=DIM); d.text((62,498),'Drift turn 140°',font=F(64,1),fill=W_); d.text((62,620),'Thrust',font=F(42),fill=DIM); d.text((560,620),'2.1 g',font=F(46,1),fill=W_,anchor='ra'); d.rounded_rectangle((62,680,560,706),8,fill=(44,32,18)); d.rounded_rectangle((62,680,400,706),8,fill=AM); d.rounded_rectangle((46,740,1250,832),16,fill=RED); d.text((648,786),'6 missiles inbound · 13 s',font=F(54,1),fill=(30,8,2),anchor='mm'); return i
def radar(s):
    i,d=base('TACTICAL','20 km',rc=RED); c=(648,492); R=340; ov=Image.new('RGB',i.size); o=ImageDraw.Draw(ov); [o.pieslice((c[0]-R,c[1]-R,c[0]+R,c[1]+R),-92+k,-90+k+2,fill=(int(20+k*.5),int(38+k*1.0),int(24+k*.6))) for k in range(60)]; i.paste(ov,(0,0),ov.convert('L').point(lambda v:200 if v else 0))
    for k in(1,2,3): d.ellipse((c[0]-R*k/3,c[1]-R*k/3,c[0]+R*k/3,c[1]+R*k/3),outline=(128,92,44),width=3)
    for k in range(12): a=k*math.pi/6; d.line((c[0]+R/3*math.cos(a),c[1]+R/3*math.sin(a),c[0]+R*math.cos(a),c[1]+R*math.sin(a)),fill=(84,60,30),width=2)
    r=random.Random(s)
    for (x,y,sx,sy,col,n) in((-.1,.35,.3,.18,GR,26),(.25,-.55,.35,.18,RED,34),(-.62,-.3,.16,.28,(110,180,255),26)):
        for _ in range(n): px,py=c[0]+R*(x+r.gauss(0,sx)*.6),c[1]+R*(y+r.gauss(0,sy)*.6); d.polygon([(px,py-11),(px-9,py+8),(px+9,py+8)],fill=col)
    d.polygon([(648,468),(630,512),(666,512)],fill=W_); d.text((62,770),'Nose up',font=F(40),fill=DIM); d.text((1236,770),'3 fleets',font=F(40),fill=DIM,anchor='ra'); return i
K={54:orbit,55:contacts,56:ship,57:orbit,58:helm,59:radar,60:radar,61:ship,62:contacts,63:radar,64:ship,65:radar,66:helm,67:ship,68:radar}
if __name__=='__main__':
    for k,f in K.items(): (f(k) if f is radar else f()).save(f'{A}bridge/en-s{k}.png')
    i=Image.new('RGB',(1296,86),(2,4,6)); d=ImageDraw.Draw(i)
    for k,t in enumerate(('THRUST','AUTO','DOCK','GUNS','MISSILE','HULL')): on=k in(3,4); d.rounded_rectangle((8+k*216,8,208+k*216,78),10,fill=AM if on else (14,22,30)); d.text((108+k*216,43),t,font=F(36,1),fill=(20,12,2) if on else (80,100,120),anchor='mm')
    i.save(A+'bridge/en-s69.png'); S=Image.new('RGB',(1296,864)); [S.paste(Image.open(f'{A}bridge/en-s{k}.png').resize((432,288)),(432*(j%3),288*(j//3))) for j,k in enumerate((54,55,56,58,59))]; S.save('v.png')
