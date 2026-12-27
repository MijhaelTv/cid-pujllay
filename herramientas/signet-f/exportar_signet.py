"""Exportación reproducible del extractor de rasgos SigNet-F a ONNX.
No entrena, no conecta a bases de datos ni utiliza firmas personales.
"""
import argparse
import hashlib
from pathlib import Path
import torch
import onnx
import onnxruntime as ort
import numpy as np
from onnxruntime.quantization import quantize_dynamic, QuantType
from thirdparty.signet import SigNet

PTH_SHA = "6605cb2d4bbc3df1ae86e9f4c6f799bb0e3a23b0f818a9abd60ab2ff877929fc"

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("pesos", type=Path, help="Pesos originales SigNet-F lambda=0.95")
    parser.add_argument("destino", type=Path, help="Directorio para el ONNX")
    args=parser.parse_args()
    if sha(args.pesos) != PTH_SHA:
        raise ValueError("El SHA-256 de los pesos no corresponde al archivo original comprobado.")
    args.destino.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(1)
    model=SigNet().eval()
    checkpoint=torch.load(args.pesos, map_location="cpu", weights_only=True)
    model.load_state_dict(checkpoint[0], strict=True)
    # Fixed shape for one image and one CPU session. Original extraction uses 150 x 220.
    raw=args.destino/"signet-f-fp32.onnx"
    dest=args.destino/"signet-f.onnx"
    sample=torch.zeros((1,1,150,220),dtype=torch.float32)
    torch.onnx.export(model, sample, str(raw), input_names=["imagen"], output_names=["caracteristicas"], opset_version=17, do_constant_folding=True, dynamo=False)
    onnx.checker.check_model(str(raw))
    # Compress dense layers only. Conv layers stay FP32 for CPU compatibility.
    quantize_dynamic(str(raw), str(dest), weight_type=QuantType.QInt8, op_types_to_quantize=["MatMul","Gemm"])
    onnx.checker.check_model(str(dest))
    opts=ort.SessionOptions();opts.intra_op_num_threads=1;opts.inter_op_num_threads=1
    original=ort.InferenceSession(str(raw),sess_options=opts,providers=["CPUExecutionProvider"])
    quant=ort.InferenceSession(str(dest),sess_options=opts,providers=["CPUExecutionProvider"])
    rng=np.random.default_rng(9)
    for i in range(5):
        x=rng.random((1,1,150,220),dtype=np.float32)
        with torch.no_grad():
            native=model(torch.from_numpy(x)).numpy().ravel()
        fp=original.run(None,{"imagen":x})[0].ravel(); q=quant.run(None,{"imagen":x})[0].ravel()
        np.testing.assert_allclose(fp,native,rtol=1e-3,atol=1e-4)
        cos=float(np.dot(fp,q)/(np.linalg.norm(fp)*np.linalg.norm(q)))
        if not np.isfinite(cos) or cos<0.995:
            raise RuntimeError(f"Cuantización fuera de tolerancia: {cos}")
        print(f"Prueba técnica {i+1}: coseno FP32/INT8 {cos:.6f}")
    print(f"ONNX FP32: {raw.stat().st_size:,} bytes; ONNX optimizado: {dest.stat().st_size:,} bytes")
    print("SHA256 ONNX:",sha(dest))

if __name__ == "__main__":
    main()
