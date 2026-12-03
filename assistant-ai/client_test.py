import grpc

import assistant_pb2
import assistant_pb2_grpc


question = "Comment récupérer mon billet PDF ?"

with grpc.insecure_channel("127.0.0.1:50051") as canal:
    assistant = assistant_pb2_grpc.AssistantServiceStub(canal)

    try:
        resultat = assistant.Discuter(
            assistant_pb2.DemandeDiscussion(question=question),
            timeout=180,
        )

        print(f"Question : {question}")
        print(f"\nTickVibe : {resultat.reponse}")

        print("\nPassages consultés :")
        for source in resultat.sources:
            print(f"- {source.document} — passage {source.passage}")

    except grpc.RpcError as erreur:
        print(f"Erreur gRPC : {erreur.code().name}")
        print(erreur.details())