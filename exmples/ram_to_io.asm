; Example 2: Memory-to-Peripheral DMA Write (RAM -> I/O)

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

MOV R1, 0x04        ; Source RAM start address
OUT DMA_ADDR, R1
MOV R2, 5           ; Transfer 5 bytes
OUT DMA_CNT, R2
MOV R3, 2           ; Control = 2 (RAM -> I/O Write)
OUT DMA_CTRL, R3
DMA_REQ             ; Trigger DREQ
HLT
