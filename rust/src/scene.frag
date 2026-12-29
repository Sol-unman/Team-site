#version 300 es
precision highp float;
in vec3 vPos,vNormal;
in vec2 vUV,vLightUV;
in vec4 vShadow;
uniform sampler2D uBase,uNormal,uMR,uLightmap,uShadow,uEmission;
uniform vec4 uBaseFactor;
uniform vec3 uEmissive,uEye,uFlashPos,uFlashDir,uLampPos[8],uLampColor[8];
uniform float uMetal,uSpecular,uRough,uNormalScale,uFlash,uLightmapScale,uLampRange[8];
out vec4 outColor;
const float PI=3.14159265;
vec3 linearize(vec3 c){return mix(c/12.92,pow((c+0.055)/1.055,vec3(2.4)),step(vec3(0.04045),c));}
vec3 normalMapped(){vec3 n=normalize(vNormal);if(!gl_FrontFacing)n=-n;
 vec3 dp1=dFdx(vPos),dp2=dFdy(vPos);vec2 duv1=dFdx(vUV),duv2=dFdy(vUV);
 vec3 q1=cross(dp2,n),q2=cross(n,dp1);vec3 t=q1*duv1.x+q2*duv2.x,b=q1*duv1.y+q2*duv2.y;
 float inv=inversesqrt(max(max(dot(t,t),dot(b,b)),1.e-10));vec3 bump=texture(uNormal,vUV).xyz*2.-1.;bump.xy*=uNormalScale;
 return normalize(mat3(t*inv,b*inv,n)*bump);}
float visibility(vec3 n,vec3 l){vec3 p=vShadow.xyz/vShadow.w*.5+.5;
 if(vShadow.w<=0.||p.x<=0.||p.x>=1.||p.y<=0.||p.y>=1.||p.z>=1.)return 0.;
 float sum=0.;float bias=max(.0006*(1.-dot(n,l)),.00018);
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){float d=texture(uShadow,p.xy+vec2(float(x),float(y))/1024.).r;sum+=p.z-bias<=d?1.:0.;}return sum/9.;}
vec3 brdf(vec3 base,vec3 n,vec3 v,vec3 l,float rough,float metal){vec3 h=normalize(v+l);float nl=max(dot(n,l),0.),nv=max(dot(n,v),.001),nh=max(dot(n,h),0.),vh=max(dot(v,h),0.);
 float a=rough*rough,a2=a*a,den=nh*nh*(a2-1.)+1.;float D=a2/(PI*den*den+.00001);float k=(rough+1.)*(rough+1.)/8.;float G=nv/(nv*(1.-k)+k)*nl/(nl*(1.-k)+k);
 vec3 F=mix(vec3(.04*uSpecular),base,metal)+(1.-mix(vec3(.04*uSpecular),base,metal))*pow(1.-vh,5.);
 return ((1.-F)*(1.-metal)*base/PI+D*G*F/(4.*nv*max(nl,.001)))*nl;}
vec3 aces(vec3 c){return clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);}
void main(){vec4 sampleBase=texture(uBase,vUV)*uBaseFactor;if(sampleBase.a<.1)discard;
 vec3 base=linearize(texture(uBase,vUV).rgb)*uBaseFactor.rgb;vec3 n=normalMapped(),v=normalize(uEye-vPos);
 vec4 mr=texture(uMR,vUV);float metal=clamp(mr.b*uMetal,0.,1.),rough=clamp(mr.g*uRough,.09,1.);
 vec3 baked=linearize(texture(uLightmap,vLightUV).rgb)*uLightmapScale;
 vec3 c=base*(baked+vec3(.005,.008,.014))*(1.-metal*.65)+uEmissive*linearize(texture(uEmission,vUV).rgb);
 vec3 toLight=uFlashPos-vPos;float d=length(toLight);vec3 l=toLight/max(d,.001);
 float cone=smoothstep(.925,.982,dot(-l,uFlashDir));float att=min(7.,48./(1.+d*d*.14))*cone*uFlash;
 if(att>.001)c+=brdf(base,n,v,l,rough,metal)*vec3(1.,.76,.43)*att*visibility(n,l);
 for(int i=0;i<8;i++){vec3 delta=uLampPos[i]-vPos;float ld=length(delta);float r=max(uLampRange[i],.1);float fall=pow(max(1.-ld/r,0.),2.)/(1.+ld*ld);c+=brdf(base,n,v,delta/max(ld,.001),rough,metal)*uLampColor[i]*fall*.14;}
 float fog=1.-exp(-length(uEye-vPos)*.023);c=mix(c,vec3(.012,.022,.032),fog);
 vec3 mapped=aces(c*1.05);outColor=vec4(pow(mapped,vec3(1./2.2)),1.);}
