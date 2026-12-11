window.DMA_PRESETS = {
  io_to_ram: {
    ioData: [0x48, 0x45, 0x4C, 0x4C, 0x4F, 0x20, 0x44, 0x4D, 0, 0, 0, 0, 0, 0, 0, 0],
    code: `; Program DMA Channel for I/O -> RAM Read
MOV R0, 0x10        ; Target RAM Start Address
OUT DMA_ADDR, R0    ; Load DMA MAR = 0x10
MOV R1, 8           ; Transfer 8 bytes
OUT DMA_CNT, R1     ; Load DMA WCR = 8
MOV R2, 1           ; Mode 1 = Peripheral Read (I/O -> RAM)
OUT DMA_CTRL, R2    ; Configure DMA Control Register
DMA_REQ             ; Trigger DREQ from Peripheral
ADD R3, R0, R1      ; CPU runs concurrently (in Cycle Stealing)
SUB R3, R3, 2
HLT`
  },
  ram_to_io: {
    ioData: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    code: `; CPU writes 5 bytes to RAM first
MOV R0, 0xAA
STORE [0x04], R0
MOV R0, 0xBB
STORE [0x05], R0
MOV R0, 0xCC
STORE [0x06], R0
MOV R0, 0xDD
STORE [0x07], R0
MOV R0, 0xEE
STORE [0x08], R0

; Configure DMA for RAM -> I/O Write
MOV R1, 0x04        ; Source RAM Start Address
OUT DMA_ADDR, R1
MOV R2, 5           ; Byte Count = 5
OUT DMA_CNT, R2
MOV R3, 2           ; Mode 2 = Peripheral Write (RAM -> I/O)
OUT DMA_CTRL, R3
DMA_REQ             ; Start DMA Transfer
HLT`
  },
  transparent_test: {
    ioData: [0x11, 0x22, 0x33, 0x44, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    code: `; Setup 4-byte transfer (Best run in Transparent Mode)
MOV R0, 0x20
OUT DMA_ADDR, R0
MOV R1, 4
OUT DMA_CNT, R1
MOV R2, 1           ; I/O -> RAM
OUT DMA_CTRL, R2
DMA_REQ

; Mix of internal ALU ops (bus free) and memory ops (bus busy)
ADD R3, R0, R1      ; Bus free -> DMA transfers byte 1
LOAD R0, [0x00]     ; CPU uses bus -> DMA waits
SUB R3, R3, 1       ; Bus free -> DMA transfers byte 2
STORE [0x01], R3    ; CPU uses bus -> DMA waits
NOP                 ; Bus free -> DMA transfers byte 3
NOP                 ; Bus free -> DMA transfers byte 4
HLT`
  },
  stress_test: {
    ioData: [0xF1, 0xF2, 0xF3, 0xF4, 0xF5, 0xF6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    code: `; Compare Burst vs Cycle Stealing on mixed workload
MOV R0, 0x30
OUT DMA_ADDR, R0
MOV R1, 6
OUT DMA_CNT, R1
MOV R2, 1
OUT DMA_CTRL, R2
DMA_REQ
LOAD R0, [0x00]
ADD R0, R0, 5
STORE [0x00], R0
LOAD R1, [0x01]
ADD R1, R1, 10
STORE [0x01], R1
HLT`
  }
};
