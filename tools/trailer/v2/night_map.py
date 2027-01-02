"""Lights of Europe and the Mediterranean for the opening shot: 500 m a pixel, 16 bit, and a soft copy for the glow in the haze."""
import os,numpy as np,cv2; os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',GDAL_HTTP_MERGE_CONSECUTIVE_RANGES='YES',GDAL_CACHEMAX='512')
import rasterio; from rasterio.windows import from_bounds; from concurrent.futures import ThreadPoolExecutor
U='/vsicurl/https://globalnightlight.s3.amazonaws.com/composites/j01_202410_ops/DNB_j01_20241001-20241031_global_ecm-slcorr_v10_ops.avg_rade9.tif'; A=os.environ.get('TRAILER','.')+'/assets/'
W,S,E,N=-15,25,45,60
def strip(i):
    with rasterio.open(U) as d: return d.read(1,window=from_bounds(W+10*i,S,W+10*(i+1),N,d.transform))
a=np.concatenate(list(ThreadPoolExecutor(6).map(strip,range((E-W)//10))),1); print(a.shape,a.max())
a=np.maximum(a-.7,0); a*=np.clip(a/.6,0,1); v=np.clip((a/120)**.5,0,1)            # below .7 is airglow and snow, not lamps
cv2.imwrite(A+'night_eu.png',(v*65535).astype(np.uint16))
g=cv2.GaussianBlur(a,(0,0),6)*.6+cv2.GaussianBlur(a,(0,0),22)*.4; cv2.imwrite(A+'night_eu_glow.png',(np.clip((cv2.resize(g,None,fx=.25,fy=.25,interpolation=cv2.INTER_AREA)/60)**.5,0,1)*65535).astype(np.uint16))
