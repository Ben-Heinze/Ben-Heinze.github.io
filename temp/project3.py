# imports
import pandas as pd 
import time
import math
import random
import numpy as np

class Node:
    def __init__(self, value, children, parents, label, delta):
        self.value = value
        self.children = children
        self.parents = parents
        self.label = label
        self.delta = delta

    def set_delta(self, delta):
        self.delta = delta
    def set_value(self, value):
        self.value = value
    def set_children(self, value):
        self.children = value
    def get_delta(self):
        return self.delta
    def get_value(self):
        return self.value
    def get_children(self):
        return self.children
    def get_parents(self):
        return self.parents
    def get_label(self):
        return self.label
    def __str__(self):
        return str(self.label)
    # this is so the results dont show straight memory location
    def __repr__(self):          
        return "mem_"+self.label
    
    
    
''' Data Preprocesssing and Gathering'''

# Classification preprocessing
def get_processed_cancer():
    cancer = pd.read_csv("./datasets/classification/breast-cancer-wisconsin.data", header=None)
    cancer.columns = [ # all cat
        'id', 
        'clump_thickness', 
        'size_uniformity', 
        'shape_uniformity', 
        'marginal_adhesion', 
        'epithelial_size', 
        'bare_nuclei', 
        'bland_chromatin', 
        'normal_nucleoli', 
        'mitoses', 
        'class'
    ]
    # There are 16 missing values out of 699 instances, and all of them are in the "bare_nuclei" feature. I suggest we try multiple methods of handling this. I believe we can remove them without consequence (but analyze this more), we can fill them with it's most common value, or we can back-fill. Any missing classifications should be removed, or used to predict on.

    #told to remove sample code number:
    cancer = cancer.drop(columns=['id'])
    # omit/fill in missing values. Replacing question marks with nan values, so I can use Dropna
    cancer = cancer.replace('?', np.nan)
    cancer = cancer.dropna()
    #index doesnt reset after drop, so you need to do it manually
    cancer = cancer.reset_index(drop=True)
    #print(cancer.info()) 
    # Wont one-hot encode for ratings.
    # No need to normalize data since all ratings are 1-10. 
    return cancer

def get_processed_car():
    car = pd.read_csv("./datasets/classification/car.data", header=None)
    car.columns = [ # all cat
        'buying', 
        'maint', 
        'doors', 
        'persons', 
        'lug_boot', 
        'safety', 
        'class'
    ]
    # There is no missing data, so we won't need to fill/omit anything
    # required to treat everythin nominally
    # TODO VDM: implement later
    # one-hot:
    # temporarily remove the classification so we can one-hot encode
    car_edit = car.copy().drop(columns='class')
    # one hot encode
    p_car = pd.get_dummies(car_edit)
    # add class back to encoded df
    p_car['class'] = car['class']
    # print(p_car.info())
    return p_car

def get_processed_cong():  
    cong = pd.read_csv("./datasets/classification/house-votes-84.data", header=None)
    cong.columns = [ # all cat
        'party',
        'handicapped-infants',
        'water-project-cost-sharing',
        'adoption-of-the-budget-resolution',
        'physician-fee-freeze',
        'el-salvador-aid',
        'religious-groups-in-schools',
        'anti-satellite-test-ban',
        'aid-to-nicaraguan-contras',
        'mx-missile',
        'immigration',
        'synfuels-corporation-cutback',
        'education-spending',
        'superfund-right-to-sue',
        'crime',
        'duty-free-exports',
        'export-administration-act-south-africa',
    ]

    # store party column so we can move it to last row (this is the predictive class)
    col_to_move = cong.pop("party")

    # replcace ? with 'a' (abstain)
    cong = cong.replace('?', 'a') # assign blanks to abstain
    # create one-hot encoding 
    p_cong = pd.get_dummies(cong)
    p_cong = pd.concat([p_cong, col_to_move], axis=1)
    # print("p_cong", p_cong)
    return p_cong

def generate_classification_data():
    p_cancer = get_processed_cancer()
    p_cancer.to_csv("./datasets/processed-data/p_cancer.csv", encoding= "utf-8", index=False)

    p_car = get_processed_car()
    p_car.to_csv("./datasets/processed-data/p_car.csv", encoding= "utf-8", index=False, header=True)

    p_cong = get_processed_cong()
    p_cong.to_csv("./datasets/processed-data/p_cong.csv", encoding= "utf-8", index=False)


# Regression preprocessing
def get_processed_abalone():
    abalone = pd.read_csv("./datasets/regression/abalone.data", header=None)
    abalone.columns = [
        'sex', # cat
        'length',
        'diameter',
        'height',
        'whole_weight',
        'shucked_weight',
        'viscera_weight',
        'shell_weight',
        'rings'
    ]
    p_abalone = abalone.drop(columns=['sex'])
    return p_abalone

def get_processed_fires():
    df = pd.read_csv("./datasets/regression/forestfires.data")

    MONTHS = {
        'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6,
        'jul': 7, 'aug': 8, 'sep': 9, 'oct': 10, 'nov': 11, 'dec': 12
    }

    DAYS = {
        'mon': 0, 'tue': 1, 'wed': 2, 'thu': 3, 'fri': 4, 'sat': 5, 'sun': 6
    }

    # month and day cyclicity
    month = df['month'].map(MONTHS)
    day = df['day'].map(DAYS)
    df['month_sin'] = np.sin(2 * np.pi * month / 12)
    df['month_cos'] = np.cos(2 * np.pi * month / 12)
    df['day_sin'] = np.sin(2 * np.pi * day / 7)
    df['day_cos'] = np.cos(2 * np.pi * day / 7)

    # target: log transform of area
    df['log_area'] = np.log(df['area'] + 1)

    return df.drop(columns=['month', 'day', 'area'])

def get_processed_machine():# {{{
    machine = pd.read_csv("./datasets/regression/machine.data", header=None)
    machine.columns = [
        'vender', # cat
        'model_name',
        'myct',
        'mmin',
        'mmax',
        'cach',
        'chmin',
        'chmax',
        'prp',
        'erp',
    ]

    return machine.drop(columns=['model_name', 'vender', 'erp'])

def generate_regression_data():
    # get dataasets
    p_abalone = get_processed_abalone()
    p_fires = get_processed_fires()
    p_machine = get_processed_machine()
    # Normalize
    p_abalone = minmax_normalize(p_abalone)
    p_fires = minmax_normalize(p_fires)
    p_machine = minmax_normalize(p_machine)
    # Save to csv
    p_abalone.to_csv("./datasets/processed-data/p_abalone.csv", encoding= "utf-8", index=False)
    p_fires.to_csv("./datasets/processed-data/p_fires.csv", encoding= "utf-8", index=False)
    p_machine.to_csv("./datasets/processed-data/p_machine.csv", encoding= "utf-8", index=False)
    return (p_abalone, p_fires, p_machine)

def get_data():
    cancer = pd.read_csv("./datasets/processed-data/p_cancer.csv", encoding= "utf-8")
    car = pd.read_csv("./datasets/processed-data/p_car.csv", encoding= "utf-8")
    cong = pd.read_csv("./datasets/processed-data/p_cong.csv", encoding= "utf-8")
    abalone = pd.read_csv("./datasets/processed-data/p_abalone.csv", encoding= "utf-8")
    fires = pd.read_csv("./datasets/processed-data/p_fires.csv", encoding= "utf-8")
    machine = pd.read_csv("./datasets/processed-data/p_machine.csv", encoding= "utf-8")
    return (cancer, car, cong, abalone, fires, machine)


''' Helpers '''
def cross_validation(df):
    results = []
    for i in range(5):
        # randomly partition df by fold partition number
        split1 = df.sample(frac=0.5)
        split2 = df.drop(split1.index)
        # Resets index (splits preserved full df's index')
        split1 = split1.reset_index(drop=True)
        split2 = split2.reset_index(drop=True)
        # add splits
        results.append((split1, split2))
        results.append((split2, split1))
    return results

def minmax_normalize(df):
    df_norm = (df - df.min()) / (df.max() - df.min())
    return df_norm

def sigmoid(x):
    sig = 1/(1+math.exp(-x))
    return sig


def softmax(outputs):
    results = []
    sum = 0
    max_val = max(outputs)
    for output in outputs:
        sum += math.exp(output-max_val) #subtracting max guards against overflow
    
    for output in outputs:
        sm = math.exp(output-max_val)/sum #subtracting max guards against overflow
        results.append(sm)
    return results
    

def print_summary(network, edges=True):
    # Print connection:
    for index, layer in enumerate(network):
        if index==0:
            print(f"Input Layer: {len(layer)} nodes")
        elif index==len(network)-1:            
            print(f"Output Layer: {len(layer)} nodes")
        else:            
            print(f"Hidden_Layer_{index}: {len(layer)} nodes")
        if edges: 
            for node in layer:
                print(f"() Node_{node.get_label()} = {node.get_value()}")
                for key, value in node.get_children().items():
                    print(f"             curr_{node}-->next_{key}: {value}") 
                    
    
'''hidden_layers_length is a list of integers. The length of the list determines the number of hidden layers, and the integers in the list determine the number of nodes in each layer. The bias node will always be the first node of a layer'''
def create_network(dataset, hidden_layers_length, output_length):       
    # Step 1: Initialize layers 
    network = [] # input layer, hidden layers, output layers  
    # Create input layer (bias + features) 
    input_layer = []
    # Create bias node
    #print("Initializing input layer...")
    bias = Node(value=1, children={}, parents=None, label="bias", delta=None)
    input_layer.append(bias)
    # create node for each feature in 
    for header in dataset.columns.tolist():
        node1 = Node(value=None, children={}, parents={}, label=header, delta=None)
        input_layer.append(node1) 
    network.append(input_layer) 
    
    # Create hidden layers (bias + tuned number)
    #print('Initializing hidden layers...')
    # if there are hidden layer inputs, create them  
    if len(hidden_layers_length) > 0: 
        # Create hidden layers from list of ints
        for size in hidden_layers_length:     
            hidden_layer= []
            # create specified number of nodes
            for i in range(size):
                # first node is always a bias node
                val = None
                label = None
                if i ==0:
                    val = 1
                    label = "bias"
                else:
                    val= None 
                    label=str(i)                     
                node = Node(value=val, children={}, parents={}, label=label, delta=None)
                hidden_layer.append(node)
            network.append(hidden_layer)
    else:      
        #print("No hidden layers specified. Skipping")
        pass
        
    # Create output layer (regression just has 1)
    #print("Initializing output layer...")
    output_layer = []
    for i in range(output_length):
        node = Node(value=None, children={}, parents={}, label=str(i+1), delta=None)
        output_layer.append(node)
    network.append(output_layer)   
 
    # Step 2: Randomize weights              
    for current_layer_index, current_layer in enumerate(network):
        #  Skip final output layer
        if current_layer_index == len(network)-1: 
            #print("breaking!!!!!!!!!!!!!!!!!!!")
            break
        
        # print("current layer index:",current_layer_index)
        # connect all nodes from this layer, to next layer unless output. Ignore bias 
        next_layer = network[current_layer_index+1]
        
        # print(f"size of current layer:{len(current_layer)}") 
        # print(f"size of next layer:{len(next_layer)}")      
        #print(f"Next layer:{next_layer}")      
         
        #print(f"assigning weights from layer {current_layer_index} --> layer {current_layer_index+1}")
        
        # for every node in current layer, create a weighted_edge to every node in the next layer bsides bias
        for current_node in current_layer: 
            for next_node_index, next_node in enumerate(next_layer): 
                # print(f"NEXT NODE: {next_node}")
                # skip if bias node 
                if next_node.get_label() != "bias": 
                    
                    # randomly assign weight between -0.01 and 0.01
                    children_dictionary = current_node.get_children()
                    parent_dictionary = next_node.get_parents()
                    val = random.uniform(-0.01, 0.01)                    
                    
                    # load value in children and parent dictionaries
                    children_dictionary[next_node] = val
                    parent_dictionary[current_node] = val
                    # print(f'{weight_key} = {d[weight_key]}')
                # else:
                    # print("Skipping bias node!")  
    return network



def randomize_weights(network):
    # Step 2: Randomize weights              
    
    for current_layer_index, current_layer in enumerate(network):
        #  Skip final output layer
        if current_layer_index == len(network)-1: 
            #print("breaking!!!!!!!!!!!!!!!!!!!")
            break
        #print("current layer index:",current_layer_index)
        # connect all nodes from this layer, to next layer unless output. Ignore bias 
        next_layer = network[current_layer_index+1]

        # print(f"size of current layer:{len(current_layer)}") 
        # print(f"size of next layer:{len(next_layer)}")      
        #print(f"Next layer:{next_layer}")      

        #print(f"assigning weights from layer {current_layer_index} --> layer {current_layer_index+1}")

        # for every node in current layer, create a weighted_edge to every node in the next layer bsides bias
        for current_node in current_layer: 
            for next_node_index, next_node in enumerate(next_layer): 
                # print(f"NEXT NODE: {next_node}")
                # skip if bias node 
                if next_node.get_label() != "bias": 

                    # get children/parent dicts to store weights in 
                    children_dictionary = current_node.get_children()
                    parent_dictionary = next_node.get_parents()
                    # generate random weight value
                    val = random.uniform(-0.01, 0.01)                    

                    # load value in children and parent dictionaries if value is None
                    # only do this if value is none. This is useful for attaching FFNN to trained AE later
                    if next_node not in children_dictionary:
                        children_dictionary[next_node] = val
                    if current_node not in parent_dictionary:
                        parent_dictionary[current_node] = val
                    # print(f'{weight_key} = {d[weight_key]}')
                # else:
                    # print("Skipping bias node!")  
    return network


'''Same thing as other network, but for autoencoding'''
def create_autoencoder_network(dataset, auto_encoder_size_fraction, post_ae_layer_size, output_length):       
    # Step 1: Initialize layers 
    ae_network = [] # input layer, ae_hidden_layer, predicted_output_layer for data  
    post_ae_layers = [] # layers to tack on after autoencoder is trained
    
    # Create input layer (bias + features) 
    input_layer = []
    # Create bias node
    print("Initializing input layer...")
    bias = Node(value=1, children={}, parents=None, label="bias", delta=None)
    input_layer.append(bias)
    # create node for each feature in 
    for header in dataset.columns.tolist():
        node1 = Node(value=None, children={}, parents={}, label=header, delta=None)
        input_layer.append(node1) 
    ae_network.append(input_layer) 

    # get number of autoencoder nodes    
    number_of_features = len(dataset.columns.tolist())
    ae_size = int(number_of_features*auto_encoder_size_fraction)
    # if fraction is >= 1, reject
    print(f"feature_size:{number_of_features}, ae_size:{ae_size}")
    if  ae_size == number_of_features:
        print("ae size is equal to number of features. Returning.") 
        return
    elif ae_size ==1:
        print("ae only has one node. In this code, that means it the hidden layer will only have a bias. Adding 1 more node to compensate")
        ae_size = 2
       
    # Create ae network (less than input layer)
    ae_layer = []
    print('Initializing hidden layers...')
    # create specified fraction of nodes    
    for i in range(ae_size):
        # first node is always a bias node
        val = None
        label = None
        if i ==0:
            val = 1
            label = "bias"
        else:
            val= None 
            label=str(i)                     
        node = Node(value=val, children={}, parents={}, label=label, delta=None)
        ae_layer.append(node)
    ae_network.append(ae_layer)

    # create the output layer (hat(x)) 
    decode_layer = []
    for input_node in ae_network[0]:
        if input_node.get_label() != "bias":
            out_label = "est_"+input_node.get_label()
            node = Node(value=None, children={}, parents={}, label=out_label, delta=None)
            decode_layer.append(node)
            
    ae_network.append(decode_layer)
    #print_summary(ae_network)    
    
    # create post-AE hidden layers for later use   
    post_ae_layer = []
    for i in range(post_ae_layer_size):
        # first node is always a bias node
        val = None
        label = None
        if i ==0:
            val = 1
            label = "bias"
        else:
            val= None 
            label=str(i)                     
        node = Node(value=val, children={}, parents={}, label=label, delta=None)
        post_ae_layer.append(node)
    post_ae_layers.append(post_ae_layer)
    
    # Create output layer (regression just has 1)
    print("Initializing output layer...")
    output_layer = []
    for i in range(output_length):
        node = Node(value=None, children={}, parents={}, label=str(i+1), delta=None)
        output_layer.append(node)
    post_ae_layers.append(output_layer)   

    # print_summary(post_ae_layers)
        
    # Step 2: Randomize weights              
    randomize_weights(ae_network)

    return ae_network, post_ae_layers


def ae_backpropagation(network, ffnn_layers, dataset, learning_rate, epochs): 
    converged = False
    epoch_count = 0   
    record_training = []

    # train autoencoder
    while not converged: 
        epoch_count+=1 # increment counter
        mse = 0
        df = dataset.copy()
        shuffled_df = df.sample(frac=1, ignore_index=False)       
        # For all training example in dataset, in random order:
        for index, example in shuffled_df.iterrows():            
            # print("Starting new example")
            features = example
            target = features.pop(features.index[-1])  
            #print(f"\n=== features === \n{features}\n")
            #print(f"=== target === \n{target}\n")
    
            # ''' Step 0: load values into network '''
            for index, node in enumerate(network[0]): # input layer 
                if node.get_label() != "bias":
                    #print(f"example[index-1]: {features.iloc[index-1]}")
                    node.set_value(features.iloc[index-1])
            #print_summary(network)
    
            # print('Step 1: Calculate z values (value of nodes) by summing over the value*weight of each previous node')
            estimated_outputs = []
            for index, layer in enumerate(network[1:], start=1):
                #print(f"\n\nGathering z values for layer {index} ({len(layer)} total nodes)")
    
                # for h=1,...,H: get parents, calculate sum(value*weight)+bias
                for node in layer: 
                    # print("node in layer {index}:",node)
                    # 
                    if node.get_label() != "bias": # skip bias
                        parent_edges = list(node.get_parents().items())  # [(parent_node, weight), ...]
                        # print(f"Parent edges from node {node.get_label()}:")
    
                        # for each parent get sum val*weight: 
                        sum_total = 0
                        for edge in parent_edges:
                            # parent_node --> child_node : weight
                            #print(f"{edge[0].get_label()} --> {node.get_label()} : {edge[1]}")                                                    
                            value = edge[0].get_value() # value of parent node
                            weight = edge[1] # weight between parent and current node
                            #print(f"parent:{edge[0].get_label()}, val:{value}, weight:{weight}"),
                            sum_total += (value*weight) 
                        #print("sum of val*weight:",sum_total)
    
                        # If it's the last layer, don't use sigmoid for prediction
                        if index != len(network)-1:
                            z = sigmoid(sum_total) 
                            #print(f"sigmoid'd z_val for {node.get_label()}: {z}")
                            node.set_value(z)
                        # For the last layer, calculate results
                        else:
                            #print("======= Step 2: Make Prediction  =========")
                            #print(f"output z_val for {node.get_label()}: {sum_total}")
                            estimated_outputs.append(sum_total)
                            node.set_value(sum_total)
                                        
                    else:
                        #print("z_val for bias: 1 (this print statement is hardcoded)") 
                        pass
            # # apply softmax to last layer 
            # soft_max_vector = softmax(estimated_outputs)
            # for softmax_index, softmax_out in enumerate(soft_max_vector):
            #     network[-1][softmax_index].set_value(softmax_out)
                
            #print_summary(network) 
            #print("======= STEP 3: CALCULATE DELTAS ========")
            '''Step 3: Calculate Error. 
                #IMPORTANT: Since this is only regression with one output layer, i'm going to hardcode this so there is only one node. This needs to be updated for classifications
    
                The delta update takes the form of: learning_rate*delta*weight*input_values. We will caclualte that delta first, then apply tyhe multiplcation of learning rate and input values later.
                '''
            # If you wanted to add minibatching, this is where you do it
    
            #print("reversed network")
            # Now that we have z values (including prediction), calculate MSE 
            network.reverse() # reverses list so we go from output layer to input layer  
            reversed_network = network # rename network to remind me its reversed
            #print("\nRN2",network)
    
    
            # TODO IMPORTANT: 
            # calculate change in output layer
            for decoder_layer_index, node in enumerate(reversed_network[0]): # calculate change
                difference = reversed_network[-1][decoder_layer_index+1].get_value() - node.get_value() # calculate difference from prediction
                mse += difference**2
                #print(f"difference for output {node}: {difference} ({target}-{node.get_value()})")
                node.set_delta(difference)
    
    
            # calculate deltas k
            #print("Calculating deltas for hidden layers") 
            # loop through every hidden layer
            for hidden_layer in reversed_network[1:-1]: 
                #print(f"hidden layer: {hidden_layer}")
                # for every node in hidden layer:
                for node in hidden_layer:
                    # skip bias nodes
                    if node.get_label() != "bias":
                        #print(node)
                        # sum of each child's delta times the weight of that delta
                        blame = 0
                        for child, weight in node.get_children().items():
                            blame += child.get_delta()*weight
                            #print(f"blame:{blame}  <-- {child.get_delta()}*{weight}")
                        derivative = node.get_value()*(1-node.get_value())# sigmoid slope
                        delta = blame*derivative
                        node.set_delta(delta) 
    
            #print("STEP 4: Commit the weight changes")
            #print("step 4 network:",network)
            # loop through every node except output
            for layer in reversed_network[:-1]: 
                #print("layer:", layer)
                for node in layer:
                    #print("- node:",node)
                    for parent in node.get_parents():
                        #print(f"--- parent:, {parent}={parent.get_value()}")
                        weight_change = learning_rate*node.get_delta()*parent.get_value()
                        #print("--- weight change:", weight_change)
                        # update parent's children-dictionary
                        child_dict =parent.get_children()
                        child_dict[node] = child_dict[node]+weight_change
                        # update node's parents-dictionary weight
                        parent_dict =node.get_parents()
                        parent_dict[parent] = parent_dict[parent]+ weight_change 
            # un-reverse network
            reversed_network.reverse()
            network = reversed_network
        mse = mse/len(dataset)
        print(f"epoch: {epoch_count}, bp_MSE: {round(mse, 6)}")
        record_training.append((epoch_count, "ae", mse))
    
        # convergent condition 
        if epoch_count >= epochs:
            converged = True                    
    
    # Once the AE is trained, swap the decode layer out for the other ffnn layers:
    # remove decode layer
    network.pop(-1)
    # remove the children
    for node in network[-1]:
        node.set_children({}) 
    epoch_count = 0 
    
    # add other layers
    for ffnn_layer in ffnn_layers:
        network.append(ffnn_layer)
    # fill empty edges with randomized weights
    network = randomize_weights(network)
        
    converged = False
    
    # train full network after ae is trained
    while not converged: 
        epoch_count+=1 # increment counter
        mse = 0
        df = dataset.copy()
        shuffled_df = df.sample(frac=1, ignore_index=False)       
        # For all training example in dataset, in random order:
        for index, example in shuffled_df.iterrows():            
            # print("Starting new example")
            features = example
            target = features.pop(features.index[-1])  
            # IMPORTANT: target needs to be divided into a list to do classification output layer will have multiple nodes
            # I am not doing classificaiton, so I'm going to assume one output node
            #print(f"\n=== features === \n{features}\n")
            #print(f"=== target === \n{target}\n")

            # ''' Step 0: load values into network '''
            for index, node in enumerate(network[0]): # input layer 
                if node.get_label() != "bias":
                    #print(f"example[index-1]: {features.iloc[index-1]}")
                    node.set_value(features.iloc[index-1])
            #print_summary(network)

            # print('Step 1: Calculate z values (value of nodes) by summing over the value*weight of each previous node')
            for index, layer in enumerate(network[1:], start=1):
                #print(f"\n\nGathering z values for layer {index} ({len(layer)} total nodes)")

                # for h=1,...,H: get parents, calculate sum(value*weight)+bias
                for node in layer: 
                    # print("node in layer {index}:",node)
                    # 
                    if node.get_label() != "bias": # skip bias
                        parent_edges = list(node.get_parents().items())  # [(parent_node, weight), ...]
                        # print(f"Parent edges from node {node.get_label()}:")

                        # for each parent get sum val*weight: 
                        sum_total = 0
                        for edge in parent_edges:
                            # parent_node --> child_node : weight
                            #print(f"{edge[0].get_label()} --> {node.get_label()} : {edge[1]}")                                                    
                            value = edge[0].get_value() # value of parent node
                            weight = edge[1] # weight between parent and current node
                            #print(f"parent:{edge[0].get_label()}, val:{value}, weight:{weight}"),
                            sum_total += (value*weight) 
                        #print("sum of val*weight:",sum_total)

                        # If it's the last layer, don't use sigmoid for prediction
                        if index != len(network)-1:
                            z = sigmoid(sum_total) 
                            #print(f"sigmoid'd z_val for {node.get_label()}: {z}")
                            node.set_value(z)
                        else:
                            #print("======= Step 2: Make Prediction  =========")
                            #print(f"output z_val for {node.get_label()}: {sum_total}")
                            node.set_value(sum_total)
                    else:
                        #print("z_val for bias: 1 (this print statement is hardcoded)") 
                        pass

            #print_summary(network) 
            #print("======= STEP 3: CALCULATE DELTAS ========")
            '''Step 3: Calculate Error. 
                #IMPORTANT: Since this is only regression with one output layer, i'm going to hardcode this so there is only one node. This needs to be updated for classifications

                The delta update takes the form of: learning_rate*delta*weight*input_values. We will caclualte that delta first, then apply tyhe multiplcation of learning rate and input values later.
                '''
            # If you wanted to add minibatching, this is where you do it

            #print("reversed network")
            # Now that we have z values (including prediction), calculate MSE 
            network.reverse() # reverses list so we go from output layer to input layer  
            reversed_network = network # rename network to remind me its reversed
            #print("\nRN2",network)


            # TODO IMPORTANT: 
            # calculate change in output layer
            for node in reversed_network[0]: # calculate change
                difference = target - node.get_value() # calculate difference from prediction
                mse += difference**2
                #print(f"difference for output {node}: {difference} ({target}-{node.get_value()})")
                node.set_delta(difference)

            # calculate deltas k
            #print("Calculating deltas for hidden layers") 
            # loop through every hidden layer
            for hidden_layer in reversed_network[1:-1]: 
                #print(f"hidden layer: {hidden_layer}")
                # for every node in hidden layer:
                for node in hidden_layer:
                    # skip bias nodes
                    if node.get_label() != "bias":
                        #print(node)
                        # sum of each child's delta times the weight of that delta
                        blame = 0
                        for child, weight in node.get_children().items():
                            blame += child.get_delta()*weight
                            #print(f"blame:{blame}  <-- {child.get_delta()}*{weight}")
                        derivative = node.get_value()*(1-node.get_value())# sigmoid slope
                        delta = blame*derivative
                        node.set_delta(delta) 

            #print("STEP 4: Commit the weight changes")
            #print("step 4 network:",network)
            # loop through every node except output
            for layer in reversed_network[:-1]: 
                #print("layer:", layer)
                for node in layer:
                    #print("- node:",node)
                    for parent in node.get_parents():
                        #print(f"--- parent:, {parent}={parent.get_value()}")
                        weight_change = learning_rate*node.get_delta()*parent.get_value()
                        #print("--- weight change:", weight_change)
                        # update parent's children-dictionary
                        child_dict =parent.get_children()
                        child_dict[node] = child_dict[node]+weight_change
                        # update node's parents-dictionary weight
                        parent_dict =node.get_parents()
                        parent_dict[parent] = parent_dict[parent]+ weight_change 
            # un-reverse network
            reversed_network.reverse()
            network = reversed_network
        mse = mse/len(dataset)
        print(f"epoch: {epoch_count}, bp_MSE: {round(mse, 6)}")
        record_training.append((epoch_count, "ffnn", mse))

        # convergent condition 
        if epoch_count >= epochs:
            converged = True                    
    return network, record_training



def backpropagation(network, dataset, learning_rate, epochs): 
    converged = False
    epoch_count = 0   

    while not converged: 
        epoch_count+=1 # increment counter
        mse = 0
        df = dataset.copy()
        shuffled_df = df.sample(frac=1, ignore_index=False)       
        # For all training example in dataset, in random order:
        for index, example in shuffled_df.iterrows():            
            # print("Starting new example")
            features = example
            target = features.pop(features.index[-1])  
            # IMPORTANT: target needs to be divided into a list to do classification output layer will have multiple nodes
            # I am not doing classificaiton, so I'm going to assume one output node
            #print(f"\n=== features === \n{features}\n")
            #print(f"=== target === \n{target}\n")
            
            # ''' Step 0: load values into network '''
            for index, node in enumerate(network[0]): # input layer 
                if node.get_label() != "bias":
                    #print(f"example[index-1]: {features.iloc[index-1]}")
                    node.set_value(features.iloc[index-1])
            #print_summary(network)
                
            # print('Step 1: Calculate z values (value of nodes) by summing over the value*weight of each previous node')
            for index, layer in enumerate(network[1:], start=1):
                #print(f"\n\nGathering z values for layer {index} ({len(layer)} total nodes)")
                
                # for h=1,...,H: get parents, calculate sum(value*weight)+bias
                for node in layer: 
                    # print("node in layer {index}:",node)
                    # 
                    if node.get_label() != "bias": # skip bias
                        parent_edges = list(node.get_parents().items())  # [(parent_node, weight), ...]
                        # print(f"Parent edges from node {node.get_label()}:")
                        
                        # for each parent get sum val*weight: 
                        sum_total = 0
                        for edge in parent_edges:
                            # parent_node --> child_node : weight
                            #print(f"{edge[0].get_label()} --> {node.get_label()} : {edge[1]}")                                                    
                            value = edge[0].get_value() # value of parent node
                            weight = edge[1] # weight between parent and current node
                            #print(f"parent:{edge[0].get_label()}, val:{value}, weight:{weight}"),
                            sum_total += (value*weight) 
                        #print("sum of val*weight:",sum_total)
                 
                        # If it's the last layer, don't use sigmoid for prediction
                        if index != len(network)-1:
                            z = sigmoid(sum_total) 
                            #print(f"sigmoid'd z_val for {node.get_label()}: {z}")
                            node.set_value(z)
                        else:
                            #print("======= Step 2: Make Prediction  =========")
                            #print(f"output z_val for {node.get_label()}: {sum_total}")
                            node.set_value(sum_total)
                    else:
                        #print("z_val for bias: 1 (this print statement is hardcoded)") 
                        pass
                       
            #print_summary(network) 
            #print("======= STEP 3: CALCULATE DELTAS ========")
            '''Step 3: Calculate Error. 
                #IMPORTANT: Since this is only regression with one output layer, i'm going to hardcode this so there is only one node. This needs to be updated for classifications
                
                The delta update takes the form of: learning_rate*delta*weight*input_values. We will caclualte that delta first, then apply tyhe multiplcation of learning rate and input values later.
                '''
            # If you wanted to add minibatching, this is where you do it
              
            #print("reversed network")
            # Now that we have z values (including prediction), calculate MSE 
            network.reverse() # reverses list so we go from output layer to input layer  
            reversed_network = network # rename network to remind me its reversed
            #print("\nRN2",network)
            
            
            # TODO IMPORTANT: 
            # calculate change in output layer
            for node in reversed_network[0]: # calculate change
                difference = target - node.get_value() # calculate difference from prediction
                mse += difference**2
                #print(f"difference for output {node}: {difference} ({target}-{node.get_value()})")
                node.set_delta(difference)

            # calculate deltas k
            #print("Calculating deltas for hidden layers") 
            # loop through every hidden layer
            for hidden_layer in reversed_network[1:-1]: 
                #print(f"hidden layer: {hidden_layer}")
                # for every node in hidden layer:
                for node in hidden_layer:
                    # skip bias nodes
                    if node.get_label() != "bias":
                        #print(node)
                        # sum of each child's delta times the weight of that delta
                        blame = 0
                        for child, weight in node.get_children().items():
                            blame += child.get_delta()*weight
                            #print(f"blame:{blame}  <-- {child.get_delta()}*{weight}")
                        derivative = node.get_value()*(1-node.get_value())# sigmoid slope
                        delta = blame*derivative
                        node.set_delta(delta) 
            
            #print("STEP 4: Commit the weight changes")
            #print("step 4 network:",network)
            # loop through every node except output
            for layer in reversed_network[:-1]: 
                #print("layer:", layer)
                for node in layer:
                    #print("- node:",node)
                    for parent in node.get_parents():
                        #print(f"--- parent:, {parent}={parent.get_value()}")
                        weight_change = learning_rate*node.get_delta()*parent.get_value()
                        #print("--- weight change:", weight_change)
                        # update parent's children-dictionary
                        child_dict =parent.get_children()
                        child_dict[node] = child_dict[node]+weight_change
                        # update node's parents-dictionary weight
                        parent_dict =node.get_parents()
                        parent_dict[parent] = parent_dict[parent]+ weight_change 
            # un-reverse network
            reversed_network.reverse()
            network = reversed_network
        mse = mse/len(dataset)
        print(f"epoch: {epoch_count}, bp_MSE: {round(mse, 6)}")
        
        # convergent condition 
        if epoch_count >= epochs:
            converged = True                    
    return network            



def test_nn(network, dataset):
    mse = 0
    df = dataset.copy()
    shuffled_df = df.sample(frac=1, ignore_index=False)       
    for index, example in shuffled_df.iterrows():            
        # print("Starting new example")
        features = example
        target = features.pop(features.index[-1])  
        # IMPORTANT: target needs to be divided into a list to do classification output layer will have multiple nodes
        # I am not doing classificaiton, so I'm going to assume one output node
        #print(f"\n=== features === \n{features}\n")
        #print(f"=== target === \n{target}\n")
    
        # ''' Step 0: load values into network '''
        for index, node in enumerate(network[0]): # input layer 
            if node.get_label() != "bias":
                #print(f"example[index-1]: {features.iloc[index-1]}")
                node.set_value(features.iloc[index-1])
        #print_summary(network)
    
        # print('Step 1: Calculate z values (value of nodes) by summing over the value*weight of each previous node')
        for index, layer in enumerate(network[1:], start=1):
            #print(f"\n\nGathering z values for layer {index} ({len(layer)} total nodes)")
    
            # for h=1,...,H: get parents, calculate sum(value*weight)+bias
            for node in layer: 
                # print("node in layer {index}:",node)
                # 
                if node.get_label() != "bias": # skip bias
                    parent_edges = list(node.get_parents().items())  # [(parent_node, weight), ...]
                    # print(f"Parent edges from node {node.get_label()}:")
    
                    # for each parent get sum val*weight: 
                    sum_total = 0
                    for edge in parent_edges:
                        # parent_node --> child_node : weight
                        #print(f"{edge[0].get_label()} --> {node.get_label()} : {edge[1]}")                                                    
                        value = edge[0].get_value() # value of parent node
                        weight = edge[1] # weight between parent and current node
                        #print(f"parent:{edge[0].get_label()}, val:{value}, weight:{weight}"),
                        sum_total += (value*weight) 
                    #print("sum of val*weight:",sum_total)
    
                    # If it's the last layer, don't use sigmoid for prediction
                    if index != len(network)-1:
                        z = sigmoid(sum_total) 
                        #print(f"sigmoid'd z_val for {node.get_label()}: {z}")
                        node.set_value(z)
                    else:
                        #print("======= Step 2: Make Prediction  =========")
                        #print(f"output z_val for {node.get_label()}: {sum_total}")
                        node.set_value(sum_total)
                        mse += (target - sum_total)**2        
    return mse/len(dataset)




def convergence(mse_list, epsilon):
    avg = sum(mse_list)/len(mse_list)
    if avg-epsilon <= avg <= avg+epsilon:
        return True
    return False


def run_all(): 
    datasets = get_data()  # (cancer, car, cong, abalone, fires, machine) 
    datasets = datasets[3:] # regression datasets
    
    learning_rates = [0.01]#, 0.05, 0.1]    
    ae_fractions = [0.3, 0.5, 0.8]
    hidden_layer_fraction = [0.5, 1.5, 2.5]
   
    
    # eta = random.choice(learning_rate)
    # ae_size = random.choice(ae_fractions)*hidden_layer_fraction
    epochs = 200  
    # The context manager automatically closes the file at the end of the block
    with open("ae_results.csv", "a", encoding="utf-8") as file:
        file.write("dataset, cv_index, learning_rate, ae_fractions, hidden_frac, h_frac2, total_epochs, epoch, training_phase, training_mse, network_type, test_mse, seconds\n")
        
        for dataset_index, dataset in enumerate(datasets):                            
            cross_validation1 = cross_validation(dataset)             
            for eta in learning_rates:    
                for cv_index, cv in enumerate(cross_validation1):                            
                    train_ds = cv[0]
                    test_ds = cv[1]
                    features = train_ds.copy()
                    features.pop(features.columns[-1])                   
                    # network 1
                    for ae_frac in ae_fractions:
                        for h_frac_2 in hidden_layer_fraction:

                            
                            # eta = random.choice(learning_rates)
                            # h1_size = int(random.choice(ae_fractions)*hidden_layer_fraction)
                            # h2_size = int(random.choice(ae_fractions)*hidden_layer_fraction)
                            cv_len = len(features.columns)
                            h2_size = int(h_frac_2*cv_len)
                                                          
                                                      
                            start_2 = time.perf_counter()      
                            print("creating AE network")
                            network, other_layers = create_autoencoder_network(features, ae_frac, h2_size, 1)
                            trained_ae_network, record_ae_training = ae_backpropagation(network, other_layers, train_ds, eta, epochs)
                            n2_mse = test_nn(trained_ae_network, test_ds)  
                            print(f"trained_mse:{n2_mse}")
                            end_2 = time.perf_counter()                            
                            e_time2 = end_2 - start_2
                            print(f"hidden layer network time: {e_time2}")                            
                            for train_ep, train_phase, train_mse in record_ae_training: 
                                file.write(f"{dataset_index}, {cv_index}, {eta}, {ae_frac}, None, {h_frac_2}, {epochs}, {train_ep}, {train_phase}, {train_mse}, ae, {n2_mse}, {e_time2}\n")                     
                            print(f"{dataset_index}, {cv_index}, {eta}, {ae_frac}, None, {h_frac_2}, {epochs}, ae, {n2_mse}, {e_time2}")                             
    
    

def main():    
    run_all()    
    # get datassts
    # generate_classification_data()
    # generate_regression_data()
    # datasets = get_data()  # (cancer, car, cong, abalone, fires, machine) 
    # abalone = datasets[3] 
    # abalone_features = abalone.copy()
    # abalone_target = abalone_features.pop('rings')
   
    # print("Creating AE Network...")
    # ae_network, ae_layers = create_autoencoder_network(abalone_features, 0.5, 10, 1)    
    # print("Training AE Network...")
    # trained_ae_network = ae_backpropagation(ae_network, ae_layers, abalone, 0.01, 50)
    # print("Trained AE Network:")
    # print_summary(trained_ae_network)    
    # # Network with no hidden layers 
    # network = create_network(abalone_features, hidden_layers_length= [10, 10], output_length=1)
    # print_summary(network)     
    # backpropagation(network, abalone, learning_rate=0.01)    
    
     
    # ae_network, post_ae_layers = create_autoencoder_network(
    #     dataset=abalone_features, 
    #     auto_encoder_size_fraction=0.5, 
    #     post_ae_layer_size=5, 
    #     output_length=1
    # )
    # print("printing ae_network") 
    # print_summary(ae_network)
    
    # print("======================================")
    # print("printing post_ae_layers") 
    

    # print("======================================")
    # print("printing post_network") 
    # ae_network.pop(-1)
    
    # # add ffnn to trained network
    # for layer in post_ae_layers: 
    #     ae_network.append(layer) 
    # randomize_weights(ae_network)    
    # print_summary(ae_network)
        
    
    
main()










