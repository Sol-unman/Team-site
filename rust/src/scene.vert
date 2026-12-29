#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUV;
layout(location=3) in vec2 aLightUV;
uniform mat4 uModel,uNormalMatrix,uVP,uLightVP;
out vec3 vPos,vNormal;
out vec2 vUV,vLightUV;
out vec4 vShadow;
void main(){vec4 world=uModel*vec4(aPos,1.);vPos=world.xyz;vNormal=normalize(mat3(uNormalMatrix)*aNormal);vUV=aUV;vLightUV=aLightUV;vShadow=uLightVP*world;gl_Position=uVP*world;}
