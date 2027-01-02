"""The music sample over the new stills, with slow moves. Cuts fall on the bars."""
import subprocess,os,sys
S=[('opening.png',0,8,1.00,1.12,.45,.45),('ws_aft.png',8,13,1.12,1.02,.45,.5),('ws_mid.png',13,18,1.0,1.12,.50,.45),('gb_mars.png',18,23,1.0,1.08,.5,.5),('gb_space.png',23,26,1.10,1.02,.5,.5),('ws_hangar.png',26,30,1.0,1.1,.45,.5),('ws_hero.png',30,39.4,1.18,1.0,.5,.5)]
W,H,F=1920,804,24; inp=[];fl=[]
for i,(f,a,b,z0,z1,x,y) in enumerate(S):
    n=round((b-a)*F); inp+=['-loop','1','-framerate','1','-t','1','-i',f]
    fl.append(f"[{i}:v]scale=3840:1608:force_original_aspect_ratio=increase:flags=lanczos,crop=3840:1608,zoompan=z='{z0}+({z1}-{z0})*on/{n}':x='(iw-iw/zoom)*{x}':y='(ih-ih/zoom)*{y}':d={n}:s={W}x{H}:fps={F},setsar=1"+(",fade=t=in:d=1.2" if i==0 else "")+(f",fade=t=out:st={b-a-1.6}:d=1.6" if i==len(S)-1 else "")+f"[v{i}]")
fl.append(''.join(f'[v{i}]' for i in range(len(S)))+f'concat=n={len(S)}:v=1:a=0[v]')
subprocess.run(['ffmpeg','-v','error','-y',*inp,'-i','music.wav','-filter_complex',';'.join(fl),'-map','[v]','-map',f'{len(S)}:a','-c:v','libx264','-crf','17','-preset','medium','-pix_fmt','yuv420p','-c:a','aac','-b:a','256k','-shortest','-movflags','+faststart','sample.mp4'],check=True); print(os.path.getsize('sample.mp4')/1e6)
