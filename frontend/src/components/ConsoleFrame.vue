<!-- 모서리를 비스듬히 자른 계기판 모양 틀. 상점·꾸미기·업적과 시작 화면이 함께 쓴다. -->
<template>
  <div class="frame"><slot /></div>
</template>

<style scoped>
.frame {
  --cut: 18px;
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  padding: 20px 24px 16px;
  /* 테두리도 같은 모양으로 잘리게 바탕을 두 겹으로 깐다 */
  clip-path: polygon(var(--cut) 0, 100% 0, 100% calc(100% - var(--cut)), calc(100% - var(--cut)) 100%, 0 100%, 0 var(--cut));
  background: linear-gradient(160deg, rgba(62, 240, 255, 0.55), rgba(177, 140, 255, 0.3) 40%, rgba(62, 240, 255, 0.35));
}
.frame::before {
  content: '';
  position: absolute;
  inset: 1px;
  z-index: -1;
  clip-path: polygon(var(--cut) 0, 100% 0, 100% calc(100% - var(--cut)), calc(100% - var(--cut)) 100%, 0 100%, 0 var(--cut));
  background:
    linear-gradient(rgba(122, 140, 255, 0.055) 1px, transparent 1px) 0 0 / 100% 32px,
    linear-gradient(90deg, rgba(122, 140, 255, 0.055) 1px, transparent 1px) 0 0 / 32px 100%,
    radial-gradient(ellipse at 80% -10%, #1d1048, transparent 60%),
    #0a0419;
}
@media (max-width: 520px) {
  .frame {
    padding: 14px 14px 10px;
  }
}
</style>
