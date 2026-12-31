// Airflow in a closed room with a ceiling fan, on a coarse grid that runs live on a phone.
//
// Method: D3Q19 lattice Boltzmann, regularised BGK collision, Smagorinsky eddy viscosity.
// The fan is an actuator disc: a body force on one layer of cells, steered until the disc moves `flow` m3/s.
// Furniture is either solid cells (S = 1, bounce-back walls) or porous cells (dr > 0, drag).
//
// Lattice speeds are converted with UF (m/s per lattice unit). The host writes S and dr, calls geom(), then step().
// Build: scripts/build-solver.sh  (clang with the wasm32 target, no libc)
#include <wasm_simd128.h>
#define MAXN 131072      // most cells the static arrays can hold
#define MAXROWS 8192     // most NY*NZ rows
#define MAXNX 120
static int NX,NY,NZ,SX,N; // SX is NX rounded up to a multiple of 4, so vector writes stay inside a row
#define ID(x,y,z) ((y)*SX*NZ+(z)*SX+(x))
static const int cx[19]={0,1,-1,0,0,0,0,1,-1,1,-1,1,-1,1,-1,0,0,0,0},cy[19]={0,0,0,1,-1,0,0,1,-1,-1,1,0,0,0,0,1,-1,1,-1},cz[19]={0,0,0,0,0,1,-1,0,0,0,0,1,-1,-1,1,1,-1,-1,1};
static const int op[19]={0,2,1,4,3,6,5,8,7,10,9,12,11,14,13,16,15,18,17};
#define A3 1.f/3
#define A18 1.f/18
#define A36 1.f/36
static const float w[19]={A3,A18,A18,A18,A18,A18,A18,A36,A36,A36,A36,A36,A36,A36,A36,A36,A36,A36,A36};
static float F0[19*MAXN],F1[19*MAXN]; static float *f=F0,*g=F1;
unsigned char S[MAXN]; float dr[MAXN]; static unsigned char S0[MAXN],H[MAXN]; // solid now, drag, solid before, fan hub
float U[MAXN][3]; float M[MAXN][4]; // velocity (lattice units) and running mean of vx, vy, vz, speed (m/s)
static float msk[MAXN]; static float rad[MAXN],tx[MAXN],tz[MAXN],ty[MAXN]; // solid mask, fan force profile and direction
static int st[MAXROWS+1]; static short lk[2*19*MAXN]; // bounce-back links per row
 static float A=5e-3f; static float DX,UF,Qt; static int yb; static float ns; static int T;
float flow; 
void*memset(void*d,int v,unsigned long n){char*p=d;for(unsigned long i=0;i<n;i++){p[i]=v;__asm__ volatile("");}return d;}
void*memcpy(void*d,const void*s,unsigned long n){char*p=d;const char*q=s;for(unsigned long i=0;i<n;i++){p[i]=q[i];__asm__ volatile("");}return d;}
static inline void cp(float*d,const float*s,int n){int x=0;for(;x+4<=n;x+=4)wasm_v128_store(d+x,wasm_v128_load(s+x));for(;x<n;x++){d[x]=s[x];__asm__ volatile("");}}
static inline void zero(float*d,int n){v128_t z=wasm_f32x4_splat(0);for(int x=0;x<n;x+=4)wasm_v128_store(d+x,z);}
typedef float v4 __attribute__((vector_size(16)));
#define L(p) ((v4)wasm_v128_load(p))
#define S4(p,v) wasm_v128_store(p,(v128_t)(v))
static inline v4 spl(float a){return (v4){a,a,a,a};}
static inline v4 vs(v4 a){return (v4)wasm_f32x4_sqrt((v128_t)a);}
static inline float sq(float a){return __builtin_sqrtf(a);}
static float pow08(float r){ // r^0.8 by Newton on y^5 = r^4
  if(r<=0) return 0; float y=r,r4=r*r*r*r; for(int k=0;k<40;k++){float y4=y*y*y*y; y-=(y4*y-r4)/(5*y4+1e-9f);} return y; }
__attribute__((export_name("ptr"))) int ptr(int k){return (int)(k==0?(void*)S:k==1?(void*)dr:k==2?(void*)M:(void*)U);}
__attribute__((export_name("getflow"))) float getflow(){return flow;}
// Room w x h x d and fan (centre fx fz, blade height fy, blade radius r) in metres, flow in m3/s.
// ulat is the lattice speed that stands for 3 m/s: higher is faster to compute but less accurate (.15 is a good balance).
// Returns the cell count, or 0 if the grid does not fit.
__attribute__((export_name("init"))) int init(int nx,int ny,int nz,float w_,float h_,float d_,float ulat,float fx,float fy,float fz,float r_,float q){
  NX=nx;NY=ny;NZ=nz;SX=(nx+3)&~3;N=SX*NY*NZ; if(N>MAXN||NY*NZ>MAXROWS||NX>MAXNX) return 0;
  DX=w_/NX; float dt=ulat*DX/3.f; UF=DX/dt; Qt=q; T=0; ns=0; A=5e-3f; f=F0; g=F1;
  for(int i=0;i<19;i++)for(int k=0;k<N;k++) f[i*N+k]=g[i*N+k]=w[i];
  for(int k=0;k<N;k++){H[k]=0;S0[k]=0;rad[k]=tx[k]=ty[k]=tz[k]=0;for(int j=0;j<4;j++)M[k][j]=0;for(int j=0;j<3;j++)U[k][j]=0;}
  yb=(int)(fy/(h_/NY)); if(yb>NY-2)yb=NY-2; float cxm=fx/(w_/NX),czm=fz/(d_/NZ);
  for(int z=0;z<NZ;z++)for(int x=0;x<NX;x++){ float X=(x+.5f-cxm)*DX,Z=(z+.5f-czm)*DX,r=sq(X*X+Z*Z); int k=ID(x,yb,z);
    if(r<.12f){H[k]=1;H[ID(x,yb+1,z)]=1;} else if(r<r_+DX/2){ float e=(r_+DX/2-r)/DX; if(e>1)e=1; float rr=r/r_; if(rr>1)rr=1; rad[k]=e*pow08(rr); tx[k]=-Z/r*.22f; tz[k]=X/r*.22f; ty[k]=-1; } }
  return N;
}
// call after writing S and dr: works out which cells touch a wall
__attribute__((export_name("geom"))) void geom(){
  for(int k=0;k<N;k++) if(H[k]) S[k]=1;
  for(int k=0;k<N;k++){ if(S0[k]&&!S[k]) for(int i=0;i<19;i++) f[i*N+k]=g[i*N+k]=w[i]; if(S[k]){U[k][0]=U[k][1]=U[k][2]=0;} S0[k]=S[k]; ((int*)msk)[k]=S[k]?-1:0; } for(int y=0;y<NY;y++)for(int z=0;z<NZ;z++)for(int x=NX;x<SX;x++)((int*)msk)[ID(x,y,z)]=-1;
  int nl=0; for(int y=0;y<NY;y++)for(int z=0;z<NZ;z++){ st[y*NZ+z]=nl; for(int x=0;x<NX;x++){ if(S[ID(x,y,z)])continue; for(int i=1;i<19;i++){ int X=x-cx[i],Y=y-cy[i],Z=z-cz[i]; if(X<0||Y<0||Z<0||X>=NX||Y>=NY||Z>=NZ||S[ID(X,Y,Z)]){lk[2*nl]=i;lk[2*nl+1]=x;nl++;} } } } st[NY*NZ]=nl;
}
// setns(0) restarts the running mean; setns(v) caps its weight, so newer samples count more
__attribute__((export_name("setns"))) void setns(float v){ if(ns>v) ns=v; }
#define P8 (MAXNX+8)
// n time steps of ulat*DX/3 seconds; avg = 1 adds them to the running mean
__attribute__((export_name("step"))) void step(int n,int avg){
  const float nu=2e-4f*2;
  for(int t=0;t<n;t++,T++){
    for(int y=0;y<NY;y++)for(int z=0;z<NZ;z++){
      float h[19][P8] __attribute__((aligned(16))); int row=ID(0,y,z);
      for(int i=0;i<19;i++){int Y=y-cy[i],Z=z-cz[i]; if(Y<0||Z<0||Y>=NY||Z>=NZ){cp(h[i],f+i*N+row,NX);continue;} const float*p=f+i*N+ID(0,Y,Z); if(cx[i]==0)cp(h[i],p,NX); else if(cx[i]>0){h[i][0]=0;cp(h[i]+1,p,NX-1);} else {h[i][NX-1]=0;cp(h[i],p+1,NX-1);} }
      for(int l=st[y*NZ+z];l<st[y*NZ+z+1];l++){int i=lk[2*l],x=lk[2*l+1]; h[i][x]=f[op[i]*N+row+x];}
      float ux_[P8],uy_[P8],uz_[P8]; const float *R=rad+row,*D=dr+row,*TX=tx+row,*TY=ty+row,*TZ=tz+row; const v4 Af=spl(A),t0=spl(3*nu+.5f); const float t3=1.f/3; const float*MS=msk+row;
      for(int x=0;x<NX;x+=4){
        v4 h0=L(h[0]+x),h1=L(h[1]+x),h2=L(h[2]+x),h3=L(h[3]+x),h4=L(h[4]+x),h5=L(h[5]+x),h6=L(h[6]+x),h7=L(h[7]+x),h8=L(h[8]+x),h9=L(h[9]+x),h10=L(h[10]+x),h11=L(h[11]+x),h12=L(h[12]+x),h13=L(h[13]+x),h14=L(h[14]+x),h15=L(h[15]+x),h16=L(h[16]+x),h17=L(h[17]+x),h18=L(h[18]+x);
        v4 rho=h0+h1+h2+h3+h4+h5+h6+h7+h8+h9+h10+h11+h12+h13+h14+h15+h16+h17+h18; v4 jx=h1-h2+h7-h8+h9-h10+h11-h12+h13-h14,jy=h3-h4+h7-h8-h9+h10+h15-h16+h17-h18,jz=h5-h6+h11-h12-h13+h14+h15-h16-h17+h18;
        v4 ir=1.f/rho, ax=jx*ir,ay=jy*ir,az=jz*ir, m=vs(ax*ax+ay*ay+az*az)*L(D+x)*2.f, r=Af*L(R+x), fx=r*L(TX+x)-m*ax, fy=r*L(TY+x)-m*ay, fz=r*L(TZ+x)-m*az;
        ax+=.5f*fx*ir;ay+=.5f*fy*ir;az+=.5f*fz*ir; v4 sp=vs(ax*ax+ay*ay+az*az)+1e-12f; v4 q=(v4)wasm_f32x4_pmin((v128_t)spl(1.f),(v128_t)(.30f/sp)); q=(v4)wasm_v128_andnot((v128_t)q,(v128_t)L(MS+x)); v4 ux=ax*q,uy=ay*q,uz=az*q;
        v4 xx=h1+h2+h7+h8+h9+h10+h11+h12+h13+h14-rho*(ux*ux+t3), yy=h3+h4+h7+h8+h9+h10+h15+h16+h17+h18-rho*(uy*uy+t3), zz=h5+h6+h11+h12+h13+h14+h15+h16+h17+h18-rho*(uz*uz+t3), xy=h7+h8-h9-h10-rho*ux*uy, xz=h11+h12-h13-h14-rho*ux*uz, yz=h15+h16-h17-h18-rho*uy*uz;
        v4 pn=vs(xx*xx+yy*yy+zz*zz+2.f*(xy*xy+yz*yz+xz*xz)); v4 ta=.5f*(t0+vs(t0*t0+18.f*1.41421356f*.0196f*pn*ir)); v4 om=1.f/ta, b=(1.f-om)*4.5f, F=(1.f-.5f*om)*3.f, tr=(xx+yy+zz)*t3, uF=ux*fx+uy*fy+uz*fz, e0=1.f-1.5f*(ux*ux+uy*uy+uz*uz);
        S4(g+row+x,(A3)*(rho*e0-b*tr-F*uF));
        {v4 c=ux,cf=fx; v4 ev=rho*(e0+4.5f*c*c)+b*(xx-tr)+F*(3.f*c*cf-uF), od=rho*3.f*c+F*cf; S4(g+1*N+row+x,(A18)*(ev+od)); S4(g+2*N+row+x,(A18)*(ev-od));}
        {v4 c=uy,cf=fy; v4 ev=rho*(e0+4.5f*c*c)+b*(yy-tr)+F*(3.f*c*cf-uF), od=rho*3.f*c+F*cf; S4(g+3*N+row+x,(A18)*(ev+od)); S4(g+4*N+row+x,(A18)*(ev-od));}
        {v4 c=uz,cf=fz; v4 ev=rho*(e0+4.5f*c*c)+b*(zz-tr)+F*(3.f*c*cf-uF), od=rho*3.f*c+F*cf; S4(g+5*N+row+x,(A18)*(ev+od)); S4(g+6*N+row+x,(A18)*(ev-od));}
        {v4 c=ux+uy,cf=fx+fy; v4 ev=rho*(e0+4.5f*c*c)+b*(xx+yy+2.f*xy-tr)+F*(3.f*c*cf-uF), od=rho*3.f*c+F*cf; S4(g+7*N+row+x,(A36)*(ev+od)); S4(g+8*N+row+x,(A36)*(ev-od));}
        {v4 c=ux-uy,cf=fx-fy; v4 ev=rho*(e0+4.5f*c*c)+b*(xx+yy-2.f*xy-tr)+F*(3.f*c*cf-uF), od=rho*3.f*c+F*cf; S4(g+9*N+row+x,(A36)*(ev+od)); S4(g+10*N+row+x,(A36)*(ev-od));}
        {v4 c=ux+uz,cf=fx+fz; v4 ev=rho*(e0+4.5f*c*c)+b*(xx+zz+2.f*xz-tr)+F*(3.f*c*cf-uF), od=rho*3.f*c+F*cf; S4(g+11*N+row+x,(A36)*(ev+od)); S4(g+12*N+row+x,(A36)*(ev-od));}
        {v4 c=ux-uz,cf=fx-fz; v4 ev=rho*(e0+4.5f*c*c)+b*(xx+zz-2.f*xz-tr)+F*(3.f*c*cf-uF), od=rho*3.f*c+F*cf; S4(g+13*N+row+x,(A36)*(ev+od)); S4(g+14*N+row+x,(A36)*(ev-od));}
        {v4 c=uy+uz,cf=fy+fz; v4 ev=rho*(e0+4.5f*c*c)+b*(yy+zz+2.f*yz-tr)+F*(3.f*c*cf-uF), od=rho*3.f*c+F*cf; S4(g+15*N+row+x,(A36)*(ev+od)); S4(g+16*N+row+x,(A36)*(ev-od));}
        {v4 c=uy-uz,cf=fy-fz; v4 ev=rho*(e0+4.5f*c*c)+b*(yy+zz-2.f*yz-tr)+F*(3.f*c*cf-uF), od=rho*3.f*c+F*cf; S4(g+17*N+row+x,(A36)*(ev+od)); S4(g+18*N+row+x,(A36)*(ev-od));}
        S4(ux_+x,ux);S4(uy_+x,uy);S4(uz_+x,uz);
      }
      for(int x=0;x<NX;x++){U[row+x][0]=ux_[x];U[row+x][1]=uy_[x];U[row+x][2]=uz_[x];}
    }
    float*X=f;f=g;g=X;
    if(T%10==0){float fl=0;for(int z=0;z<NZ;z++)for(int x=0;x<NX;x++){int k=ID(x,yb,z);if(rad[k]>0)fl-=U[k][1]*UF*DX*DX;} float e=(Qt-fl)/Qt; e=e>1?1:e<-1?-1:e; A*=1+.02f*e; flow=fl;}
    if(avg&&T%4==0){ ns+=1; float b=1/ns; for(int k=0;k<N;k++){float a=U[k][0]*UF,c=U[k][1]*UF,d=U[k][2]*UF; M[k][0]+=(a-M[k][0])*b;M[k][1]+=(c-M[k][1])*b;M[k][2]+=(d-M[k][2])*b;M[k][3]+=(sq(a*a+c*c+d*d)-M[k][3])*b;} }
  }
}
// start from a known average flow (written to U in m/s) instead of still air
__attribute__((export_name("seed"))) void seed(float a0){
  A=a0; for(int k=0;k<N;k++){ float u=U[k][0]/UF,v=U[k][1]/UF,q=U[k][2]/UF; if(S[k])u=v=q=0; float e=1-1.5f*(u*u+v*v+q*q); for(int i=0;i<19;i++){float c=3*(cx[i]*u+cy[i]*v+cz[i]*q); f[i*N+k]=g[i*N+k]=w[i]*(e+c+.5f*c*c);} U[k][0]=u;U[k][1]=v;U[k][2]=q; } }
__attribute__((export_name("force"))) float force(){return A;}
